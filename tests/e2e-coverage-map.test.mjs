/**
 * The end-to-end COVERAGE MAP (run under `npm test`: no browser, no network,
 * no credentials).
 *
 * WHY THIS EXISTS. The other guards in this repo ask "is this thing correct".
 * This one asks "is this thing tested at all", which is the question nobody
 * answers on their own initiative. A suite of end-to-end specs grows in the
 * direction of whatever was last broken, and the surfaces nobody has looked at
 * are exactly the surfaces nobody knows are uncovered. So the map is written
 * down, checked in both directions, and every gap carries a reason and the
 * trigger that closes it.
 *
 * HOW IT WORKS.
 *
 *  1. It WALKS `src/app` for every `route.ts` and every `page.tsx` and keys
 *     them the way a SPEC's `covers` does: the path under `src/app` with the
 *     trailing `/route.ts` or `/page.tsx` removed, route groups kept verbatim.
 *     A hand-written list of routes is a list that is wrong by the end of the
 *     week, so there is no hand-written list.
 *  2. The EXERCISED set is assembled from three places: every `SPEC.covers` in
 *     `scripts/e2e-fixtures/` whose `SPEC.status` is "verified", the
 *     `AUTH_BATTERIES` map below, which names what each fetch battery under
 *     `scripts/e2e/tests/` drives, and the emulator browser suite
 *     (`tests/e2e-emulators/*.spec.mjs`), whose specs' `covers` live in
 *     `scripts/e2e/emulators/covers.mjs` (a spec cannot export one: importing
 *     it runs its tests). Those are held to the stronger check described at
 *     "the emulator suite" below, and the summary says which suite covers a key.
 *  3. Everything else must be in `NOT_COVERED`, with a written reason and a
 *     written trigger. A key with neither an exercising spec nor an entry
 *     fails, naming itself.
 *
 * A SPEC WHOSE STATUS IS "unverified" CONTRIBUTES NOTHING. A spec that has
 * never passed end to end proves nothing about the routes it names, and a
 * coverage map that counted intentions would be a map that lies in the
 * direction nobody checks. Those specs are printed on every run, so writing
 * one and never running it is loud rather than quiet.
 *
 * BOTH DIRECTIONS, like every registry in this repo. An entry whose key no
 * longer exists fails (the route moved and the reason went stale with it). An
 * entry whose key a verified spec now covers fails (the burn-down rule: a
 * spec's pull request moves its keys out of this list in the same diff). A
 * `covers` key that resolves to no file fails, which
 * `tests/funnel-harness-guards.test.mjs` also checks, deliberately: the two
 * guards disagree the day somebody edits one of them.
 *
 * WHAT IT CANNOT SEE. It reads declarations, not behaviour. A spec that visits
 * a page and asserts nothing about it still counts that page as covered, and
 * an API route a page calls internally is covered only because a human wrote
 * it into `covers`. The map's honesty therefore rests on the SPEC modules
 * being honest about what they drove, which is the same bargain
 * `KNOWN_MISSING_INDEXES` and `MUST_GUARD` make.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { duplicateKeysIn, duplicateKeysInText } from "./lib/duplicateKeys.mjs";
import { keySegments, keysRequestedBy, pathMatchesKey } from "./lib/emulatorSpecRequests.mjs";
import { COVERS as EMULATOR_COVERS } from "../scripts/e2e/emulators/covers.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_DIR = join(REPO_ROOT, "src", "app");
const FIXTURES_DIR = join(REPO_ROOT, "scripts", "e2e-fixtures");
const BATTERIES_DIR = join(REPO_ROOT, "scripts", "e2e", "tests");
const EMULATOR_SPECS_DIR = join(REPO_ROOT, "tests", "e2e-emulators");

/**
 * Every route or page in the app, keyed as a SPEC's `covers` names it and
 * mapped to the file it came from, so a failure can print the file rather than
 * leave the reader to find it.
 */
function appKeys(kind) {
  const file = kind === "routes" ? "route.ts" : "page.tsx";
  const found = new Map();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === file) {
        const key = `/${relative(APP_DIR, dirname(path)).split("\\").join("/")}`;
        found.set(key === "/." ? "/" : key, relative(REPO_ROOT, path).split("\\").join("/"));
      }
    }
  };
  walk(APP_DIR);
  return found;
}

const ROUTE_KEYS = appKeys("routes");
const PAGE_KEYS = appKeys("pages");
/** One map, because a key is unique across both kinds and the map is one map. */
const ALL_KEYS = new Map([...ROUTE_KEYS, ...PAGE_KEYS]);

/* -------------------------------------------------------------------------
 * 1. What the fetch batteries drive
 * ---------------------------------------------------------------------- */

/**
 * The nine batteries under `scripts/e2e/tests/`, and the routes each one
 * really drives. Written by reading them, one entry per file, checked in both
 * directions: a battery with no entry fails, an entry naming a file that is
 * gone fails, and a `drives` key that is not a route or page in `src/app`
 * fails.
 *
 * These are `fetch()` batteries rather than browser specs, so what they prove
 * is narrower: the route answers correctly. Nothing about the page that calls
 * it. That is enough to call the ROUTE exercised, which is what this map is
 * about, and it is why the pages in `redirectOnly` below are NOT counted.
 *
 * BOTH CI JOBS RUN THEM (`npm run e2e:local` in the local job, `npm run e2e`
 * in the dev job, before each one's browser step), because a credit collected
 * by no job is a credit that rots. If that ever stops being true, the honest
 * move is to say so here rather than to keep counting these routes.
 */
const AUTH_BATTERIES = {
  "api-path-separators.test.mjs": {
    why:
      "The proxy chokepoint: an encoded slash in any /api path is answered 404 before a " +
      "handler runs, and the same path with a plain id reaches the handler (401).",
    // Requests /api/tasks/[id]/notify, but only to prove the proxy answers first and that
    // a plain id gets through to the handler. The handler itself is not exercised, so
    // that key stays in NOT_COVERED.
    drives: [],
  },
  "password-set.test.mjs": {
    why: "The throwaway password is really replaced and the old session really revoked.",
    drives: ["/api/register/password-set", "/api/verify-email/reconcile"],
  },
  "persona-route-gates.test.mjs": {
    why:
      "The standing red team: every route and every authed page requested as every persona " +
      "against a real build with an emulator behind it, and each answer held to " +
      "tests/persona-route-gates.registry.mjs.",
    // Requests every route and page, but with ids that address nothing and
    // empty bodies, so what it proves is each GATE's answer to each persona
    // and never a handler's work. Nothing enters the exercised set.
    drives: [],
  },
  "protected-route-gate.test.mjs": {
    why:
      "The proxy gate: a protected path 307s to /login?next=, a minted cookie opens it, " +
      "and DELETE closes it again.",
    drives: ["/api/auth/session"],
    /**
     * Pages this battery requests, but only ever as a SIGNED-OUT visitor whose
     * request is redirected before the page renders. That proves the gate, not
     * the page, so these do not enter the exercised set: each one carries a
     * NOT_COVERED entry that says the redirect is all that is asserted, and
     * the test below checks the entry says so.
     */
    redirectOnly: [
      "/(app)/dashboard",
      "/(app)/tasks",
      "/(app)/credentials",
      "/(app)/profile",
      "/(app)/newsletter",
      "/(app)/admin/(admin-only)",
      "/collaborator",
    ],
    /**
     * Paths it also requests that resolve to no page at all. `/calendar` is in
     * `PROTECTED_PREFIXES` in src/proxy.ts and has no page behind it yet, so
     * the 307 comes from the proxy and there is nothing to cover. Declared
     * rather than dropped: the day a page lands there, this list is wrong and
     * the test says so.
     */
    unmappedPaths: {
      "/calendar": "PROTECTED_PREFIXES names it, but no page.tsx exists for it yet.",
    },
  },
  "public-write-gating.test.mjs": {
    why:
      "The same question as recaptcha-gate.test.mjs, asked of the other public writer: the " +
      "RSVP bot gate is live on every deployed backend, and it runs BEFORE the event is " +
      "fetched. Deliberately a twin rather than an addition, because the two routes hold the " +
      "secret independently and a check that proved one and implied the other is how the " +
      "second one drifts.",
    // It only ever posts a junk token to an event id that cannot exist, so the
    // handler is refused at the gate and never runs. That proves the gate, not
    // the route, so the key stays in NOT_COVERED.
    drives: [],
  },
  "recaptcha-gate.test.mjs": {
    why: "The reCAPTCHA gate is live on every deployed backend: a junk token must bounce.",
    drives: ["/api/register"],
  },
  "register-email-flow.test.mjs": {
    why:
      "What /api/register puts in the inbox, and the emailed link driven through to a " +
      "working credential. Local mode only.",
    drives: ["/api/register", "/api/register/password-set", "/verify-email/[tokenId]"],
  },
  "register-enumeration.test.mjs": {
    why: "Account-enumeration uniformity on /api/register. Local mode only.",
    drives: ["/api/register"],
  },
  "security-headers.test.mjs": {
    why:
      "The response headers next.config.ts declares are what a running server sends: HSTS, " +
      "X-Frame-Options, Referrer-Policy, Permissions-Policy, nosniff, the CSP header, " +
      "and the service worker's own no-store rule surviving the global rule.",
    // Requests the home page, the sign-in page, a protected redirect, an API
    // refusal and two static files, and reads only their headers. That proves
    // the headers, not any handler, so nothing here enters the exercised set.
    drives: [],
  },
  "token-negatives.test.mjs": {
    why: "Forged, edited, expired and cross-scope magic-link tokens are all refused.",
    drives: ["/api/verify-email/confirm"],
  },
  "uni-email-gate.test.mjs": {
    why: "The university-email gate: a non-Nottingham address is refused.",
    drives: ["/api/verify-email/send"],
  },
  "uni-email-inbox.test.mjs": {
    why: "Enumeration uniformity on the uni-email leg extends to what lands in the inbox.",
    /**
     * NOT `/verify-email/[tokenId]`, though this battery reads the link out of
     * the mail: it only string-matches the prefix the link is supposed to
     * carry and never requests the page, so it proves what was sent, not what
     * renders. `register-email-flow.test.mjs` really GETs that page, and the
     * page's coverage rests there alone.
     */
    drives: [
      "/api/register",
      "/api/verify-email/send",
      "/api/verify-email/confirm",
      "/api/verify-email/reconcile",
    ],
  },
  "uni-email-stamp.test.mjs": {
    why: "The two-phase uniEmailVerifiedAt stamp and its survival of the session revocation.",
    drives: [
      "/api/verify-email/confirm",
      "/api/verify-email/reconcile",
      "/api/register/password-set",
    ],
  },
};

/* -------------------------------------------------------------------------
 * 2. The gaps, each with a reason and a trigger
 * ---------------------------------------------------------------------- */

/**
 * Every route and page no spec and no battery exercises, with the reason it is
 * uncovered and the trigger that closes it.
 *
 * `reason` says why the gap is acceptable TODAY. `coverWhen` is a trigger, not
 * a wish: a thing that will happen, on which somebody writes the spec. "When
 * we get round to it" is not a trigger, which is why both strings are
 * length-checked and why the burn-down rule is that a spec's pull request
 * deletes its keys from here in the same diff.
 *
 * It is long on purpose. The list is the honest shape of the suite on the day
 * it shipped: the journeys the specs drive, and every other surface written
 * down rather than quietly absent.
 */
const NOT_COVERED = {
  // Worksheet engine. Built in a parallel branch during the week this map
  // landed (#278, #279) and still moving; a spec written against today's shape
  // would be thrown away with its next iteration.
  "/api/worksheets/circulations/[circulationId]/aggregate": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/aggregate belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/close": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/close belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/export": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/export belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/notify-copy-edited": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/notify-copy-edited belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/responses/[uid]/return": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/responses/[uid]/return belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/responses/[uid]/unfreeze": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/responses/[uid]/unfreeze belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations": {
    reason:
      "Worksheet engine: /api/worksheets/circulations belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/recipients": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/recipients belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/submit": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/submit belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/circulations/[circulationId]/upload": {
    reason:
      "Worksheet engine: /api/worksheets/circulations/[circulationId]/upload belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/recipients": {
    reason:
      "Worksheet engine: /api/worksheets/recipients belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/worksheets/[worksheetId]": {
    reason:
      "Worksheet engine: /api/worksheets/[worksheetId] belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/(app)/worksheets/(author)": {
    reason:
      "Worksheet engine: /(app)/worksheets/(author) belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/(app)/worksheets/(author)/[worksheetId]": {
    reason:
      "Worksheet engine: /(app)/worksheets/(author)/[worksheetId] belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/(app)/worksheets/(author)/[worksheetId]/circulations/[circulationId]": {
    reason:
      "Worksheet engine: /(app)/worksheets/(author)/[worksheetId]/circulations/[circulationId] belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/(app)/worksheets/respond/[circulationId]": {
    reason:
      "Worksheet engine: /(app)/worksheets/respond/[circulationId] belongs to a parallel build that is still landing on dev, so its shape is not yet stable enough to pin.",
    coverWhen:
      "When the worksheet engine has landed in full and its first circulation has gone to real committee members.",
  },
  "/api/account/delete": {
    reason:
      "Account deletion is irreversible and its sweep is pinned by three unit suites over a fake database.",
    coverWhen:
      "When account deletion is offered to members rather than run by hand, because a missed row is then somebody's data left behind.",
  },
  "/api/admin/application-emails/[templateId]/send-test": {
    reason:
      "Email rendering: /api/admin/application-emails/[templateId]/send-test renders a template for a person who is looking at the result, so a bad render is seen the moment it happens.",
    coverWhen:
      "When a template's copy is generated rather than written, so nobody reads it before it sends.",
  },
  "/api/admin/application-emails/preview": {
    reason:
      "Email rendering: /api/admin/application-emails/preview renders a template for a person who is looking at the result, so a bad render is seen the moment it happens.",
    coverWhen:
      "When a template's copy is generated rather than written, so nobody reads it before it sends.",
  },
  "/api/admin/backfill-subscriptions": {
    reason:
      "Admin CRUD: /api/admin/backfill-subscriptions answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/collaborators/verification": {
    reason:
      "Admin CRUD: /api/admin/collaborators/verification answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/config/task-emails": {
    reason:
      "Admin CRUD: /api/admin/config/task-emails answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/course-emails/[templateId]/send-test": {
    reason:
      "Email rendering: /api/admin/course-emails/[templateId]/send-test renders a template for a person who is looking at the result, so a bad render is seen the moment it happens.",
    coverWhen:
      "When a template's copy is generated rather than written, so nobody reads it before it sends.",
  },
  "/api/admin/course-emails/preview": {
    reason:
      "Email rendering: /api/admin/course-emails/preview renders a template for a person who is looking at the result, so a bad render is seen the moment it happens.",
    coverWhen:
      "When a template's copy is generated rather than written, so nobody reads it before it sends.",
  },
  "/api/admin/courses-config": {
    reason:
      "Admin CRUD: /api/admin/courses-config answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/deliverability/exports": {
    reason:
      "Admin CRUD: /api/admin/deliverability/exports answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/deliverability/sends": {
    reason:
      "Admin CRUD: /api/admin/deliverability/sends answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/deliverability/suppressed": {
    reason:
      "Admin CRUD: /api/admin/deliverability/suppressed answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/deliverability/suppressed/[docId]": {
    reason:
      "Admin CRUD: /api/admin/deliverability/suppressed/[docId] answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/impersonate": {
    reason:
      "View as: /api/admin/impersonate mints a custom token for another member's account, so driving it would act as that member.",
    coverWhen:
      "When impersonation can be driven on a project of its own rather than a shared one.",
  },
  "/api/admin/impersonate/exit": {
    reason:
      "View as: /api/admin/impersonate/exit ends a view-as session, which exists only once /api/admin/impersonate has started one as another member.",
    coverWhen:
      "When impersonation can be driven on a project of its own rather than a shared one.",
  },
  "/api/admin/flags/choices": {
    reason:
      "Admin CRUD: /api/admin/flags/choices fills the form an admin adds a flag with (courses, events and a day), and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/flags/open": {
    reason:
      "Admin CRUD: /api/admin/flags/open draws the Flags page for one admin, and its failure lands on that admin's own screen; tests/member-conduct-flag.test.mjs runs the real handler, the list's recorded opening and the refusal when it cannot be recorded.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/applications": {
    reason:
      "Admin CRUD: /api/admin/flags/courses/[roundId]/[programmeId]/applications draws the Flag column on one admin's All applications, and its failure lands on that admin's own screen beside a list that draws without it; tests/admin-flag-columns.test.mjs runs the real handler as every kind of caller, the list's recorded opening and the refusal when it cannot be recorded.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/people": {
    reason:
      "Admin CRUD: /api/admin/flags/courses/[roundId]/[programmeId]/people draws the Flag column on one admin's People tab of an intake, and its failure lands on that admin's own screen beside a table that draws without it; tests/admin-flag-columns.test.mjs runs the real handler as every kind of caller, the list's recorded opening and the refusal when it cannot be recorded.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/several": {
    reason:
      "Admin CRUD: /api/admin/flags/courses/[roundId]/[programmeId]/several answers one admin's deliberate press on a finished course's People tab, and its failure lands on that admin's own screen; tests/admin-flag-columns.test.mjs runs the real handler as every kind of caller, the most it takes, a full record and an account that is gone.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/members/[uid]/conduct-flag/[entryId]": {
    reason:
      "Admin CRUD: /api/admin/members/[uid]/conduct-flag/[entryId] answers one admin's deliberate press on one flag, and its failure lands on that admin's own screen; tests/member-conduct-flag.test.mjs runs the real handlers.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/members/[uid]/conduct-flag": {
    reason:
      "Admin CRUD: /api/admin/members/[uid]/conduct-flag answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/members/[uid]/conduct-flag/open": {
    reason:
      "Admin CRUD: /api/admin/members/[uid]/conduct-flag/open is an admin opening one member's conduct record on that member's page, and its failure lands on that admin's own screen; tests/member-conduct-flag.test.mjs runs the real handler, the recorded opening and the refusal when it cannot be recorded.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/membership/export": {
    reason:
      "Membership: the column matching behind /api/admin/membership/export is a guess until a real Students' Union export exists to match against.",
    coverWhen:
      "When a real SU export is in hand and can be checked in as a fixture.",
  },
  "/api/admin/membership/import": {
    reason:
      "Membership: the column matching behind /api/admin/membership/import is a guess until a real Students' Union export exists to match against.",
    coverWhen:
      "When a real SU export is in hand and can be checked in as a fixture.",
  },
  "/api/admin/membership/import/[batchId]/abandon": {
    reason:
      "Membership: the column matching behind /api/admin/membership/import/[batchId]/abandon is a guess until a real Students' Union export exists to match against.",
    coverWhen:
      "When a real SU export is in hand and can be checked in as a fixture.",
  },
  "/api/admin/membership/import/[batchId]/commit": {
    reason:
      "Membership: the column matching behind /api/admin/membership/import/[batchId]/commit is a guess until a real Students' Union export exists to match against.",
    coverWhen:
      "When a real SU export is in hand and can be checked in as a fixture.",
  },
  "/api/admin/membership/periods/[periodId]": {
    reason:
      "Membership: /api/admin/membership/periods/[periodId] is an admin action whose result lands on the console that called it.",
    coverWhen:
      "When a period is recounted for a real cohort, because the number it prints is the one the Students' Union is given.",
  },
  "/api/admin/membership/periods/[periodId]/recount": {
    reason:
      "Membership: /api/admin/membership/periods/[periodId]/recount is an admin action whose result lands on the console that called it.",
    coverWhen:
      "When a period is recounted for a real cohort, because the number it prints is the one the Students' Union is given.",
  },
  "/api/admin/migrate-notifications": {
    reason:
      "Admin CRUD: /api/admin/migrate-notifications answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/registrations": {
    reason:
      "Admin CRUD: /api/admin/registrations answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/registrations/[uid]": {
    reason:
      "Admin CRUD: /api/admin/registrations/[uid] answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/registrations/summary": {
    reason:
      "Admin CRUD: /api/admin/registrations/summary answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/scheduler": {
    reason:
      "Scheduler: /api/admin/scheduler is executed against a fake database in tests/scheduler.test.mjs, which reaches branches a browser run cannot schedule.",
    coverWhen:
      "When a marker or cursor change has to be proven against real Firestore rather than the fake.",
  },
  "/api/admin/scheduler/config": {
    reason:
      "Scheduler: /api/admin/scheduler/config is executed against a fake database in tests/scheduler.test.mjs, which reaches branches a browser run cannot schedule.",
    coverWhen:
      "When a marker or cursor change has to be proven against real Firestore rather than the fake.",
  },
  "/api/admin/scheduler/run": {
    reason:
      "Scheduler: /api/admin/scheduler/run is executed against a fake database in tests/scheduler.test.mjs, which reaches branches a browser run cannot schedule.",
    coverWhen:
      "When a marker or cursor change has to be proven against real Firestore rather than the fake.",
  },
  "/api/admin/site-notice": {
    reason:
      "Admin CRUD: /api/admin/site-notice answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/subscriptions/[id]": {
    reason:
      "Admin CRUD: /api/admin/subscriptions/[id] answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/subscriptions/[id]/set-status": {
    reason:
      "Admin CRUD: /api/admin/subscriptions/[id]/set-status answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/test-email": {
    reason:
      "Email rendering: /api/admin/test-email renders a template for a person who is looking at the result, so a bad render is seen the moment it happens.",
    coverWhen:
      "When a template's copy is generated rather than written, so nobody reads it before it sends.",
  },
  "/api/admin/users/[uid]": {
    reason:
      "Admin CRUD: /api/admin/users/[uid] answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admissions/applications/me": {
    reason:
      "/api/admissions/applications/me answers the signed-in applicant with their own applications, and a wrong answer is visible on the status hub that renders it.",
    coverWhen:
      "When the first round publishes its decisions, because this is the screen an applicant refreshes.",
  },
  "/api/admissions/programmes/menu": {
    reason:
      "The courses the menu lists under Courses: a read the shell asks once, whose failure leaves today's menu; tests/programmes-menu-home.test.mjs runs the route and the combined form's loader as every kind of reader, with its reads counted, and the menu with no answer, a failed one and a slow one; tests/menu-courses.test.mjs runs the per-course term's intakes through the same route as an admin, a lead, a reviewer, somebody whose standing has lapsed and somebody on nothing.",
    coverWhen:
      "When a browser spec walks a lead or a reviewer from the menu into their course, which is the journey these entries start.",
  },
  "/api/admissions/forms": {
    reason:
      "Application forms: /api/admissions/forms is pressed by an admin who reads the outcome on the screen in front of them, and tests/applications-editor-routes.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the first application form is opened to applicants, because from then on what an admin saves here is what real people are asked.",
  },
  "/api/admissions/forms/[roundId]": {
    reason:
      "Application forms: /api/admissions/forms/[roundId] is pressed by an admin who reads the outcome on the screen in front of them, and tests/applications-editor-routes.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the first application form is opened to applicants, because from then on what an admin saves here is what real people are asked.",
  },
  "/api/admissions/forms/[roundId]/application": {
    reason:
      "The new application form's read and draft save. Both are executed against an in-memory store by tests/applications-apply-routes.test.mjs (gate, hidden forms, window, the first save, the counters), and the form that calls them has been driven by hand at 390 and 1440, but no browser spec drives it yet.",
    coverWhen:
      "Before the new form opens to applicants (the spring intake): an applicant spec that fills the form in, leaves it, comes back and sends it.",
  },
  "/api/admissions/forms/[roundId]/application/access-requirements": {
    reason:
      "The applicant's own access-requirements answer on the new application form. Both handlers are executed against an in-memory store by tests/applications-d2-zeta-access-requirements.test.mjs (the gate, view-as, hidden forms, the window, the limit, no row without an application, the application left untouched), and the box that calls them has been driven by hand at 390 and 1440, but no browser spec drives it yet.",
    coverWhen:
      "With the applicant spec for the new form: it types in the box on the last step, leaves, comes back and finds it there.",
  },
  "/api/admissions/forms/[roundId]/application/availability": {
    reason:
      "Changing when you're free from the application page until groups go out. Executed by tests/course-hub-when-free.test.mjs as every kind of caller (who may, the week written, the version kept, the board and the times picture reading it, the page's card), with no browser spec yet.",
    coverWhen:
      "When a browser spec signs in as somebody holding a place before Publish, changes their week on the application page, and the allocation board's fit marks follow it.",
  },
  "/api/admissions/forms/[roundId]/application/send": {
    reason:
      "The new application form's send. Executed by tests/applications-apply-routes.test.mjs (issues refused, the two copies, the counters, sending again, the version a send replaces), with no browser spec yet.",
    coverWhen:
      "With the spec above: the send is the last step of the same journey.",
  },
  // The application form's review screens. The loaders and writers behind
  // every one of these are executed offline by
  // tests/applications-review-routes.test.mjs against an in-memory database.
  "/(app)/admin/admissions/forms/[roundId]/intake": {
    reason:
      "An admin's page for planning the whole intake. Its first plan is the site's own draft and sends nothing; the routes it calls are executed by tests/applications-intake-plan.test.mjs and the draft by tests/applications-intake-match.test.mjs.",
    coverWhen:
      "With the assessment route's spec, once the harness can stand in for Anthropic and Pangram: a term with reviews, Read everyone, Plan with Claude, then Apply through the decision route.",
  },
  "/api/admissions/forms/[roundId]/intake": {
    reason:
      "An admin's plan of the whole intake, with Claude's changes and facilitator lists. It writes nothing; who may ask, what Claude is sent and what is kept of its advice are executed by tests/applications-intake-plan.test.mjs.",
    coverWhen:
      "With the intake page's spec above, once the harness can stand in for Anthropic.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/placement": {
    reason:
      "One person's placement: who may, what a pick writes through the decision route, and that it is recorded as the admin's, are executed by tests/applications-intake-plan.test.mjs.",
    coverWhen:
      "With the intake page's spec: a term with decisions, a pick on the Placement box beside an application, then the programme lists agree.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/second-place": {
    reason:
      "A second place, given and taken back by an admin once decisions have gone out: who may, every refusal and that nothing is emailed are executed by tests/applications-second-place.test.mjs, and the whole path through the hand-over, the board, Publish and the registers by tests/applications-second-place-journey.test.mjs.",
    coverWhen:
      "With a spec of a term after decision day: Give a second place in the box beside an application, then the hand-over and the board on the second programme.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/joined-week": {
    reason:
      "\"In the group since week N\" on a person's page under the programme, an admin's alone: who may and every refusal are executed by tests/applications-second-place.test.mjs, and the week then filled on a past register by tests/applications-second-place-journey.test.mjs.",
    coverWhen:
      "With a spec of the person's page on a run under way: set the week, then correct an earlier register for them.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/spoken-to": {
    reason:
      "Mark as spoken to and Undo, from an intake's Home and a person's panel, for an admin and the course's leads after a second note that somebody had not done the reading: who may, every refusal, the line's rule (shown, gone, back after another note or an undo) and that nobody is emailed are executed by tests/from-facilitators.test.mjs, from reports sent through the real report route.",
    coverWhen:
      "With the emulator journey of an intake's session, once it exists: a second such note, then the lead's Home asks, Mark as spoken to takes the line away and the panel says who spoke to them.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/reports/[reportId]/follow-up": {
    reason:
      "Done on a hand a facilitator asked for in a session report, from an intake's Home, for an admin and the course's leads: who may, every refusal and that the line goes are executed by tests/from-facilitators.test.mjs, from a report sent through the real report route.",
    coverWhen:
      "With the emulator journey of an intake's session, once it exists: a facilitator asks for a hand, then the lead's Home shows it and Done takes it away.",
  },
  "/api/admissions/forms/[roundId]/intake/fill": {
    reason:
      "The one-button fill: that it places only people nobody has placed and never overrides are executed by tests/applications-intake-plan.test.mjs.",
    coverWhen: "With the intake page's spec above.",
  },
  "/api/admissions/forms/[roundId]/intake/clear": {
    reason:
      "Deletes every stored read on a form. Who may, the confirm in the body, and that only that form's assessments go are executed by tests/applications-intake-plan.test.mjs.",
    coverWhen:
      "With the intake page's spec above: Clear all reads after Read everyone, then the reads are gone.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/arrangement": {
    reason:
      "An admin's proposed arrangement into groups, with Claude's facilitators and moves, and the programme's lead's without Claude. It writes nothing; the plan and the checks on Claude's advice are executed by tests/applications-arrange-plan.test.mjs and tests/applications-arrange-advice.test.mjs, and who is answered, that Claude is never asked for a lead and that a lead's suggestion is built from no row or week the lead may not read by tests/course-hub-suggest-for-the-lead.test.mjs.",
    coverWhen:
      "With the assessment route's spec, once the harness can stand in for Anthropic: a course hub world after the hand-over, Suggest, then Apply through the site's own routes.",
  },
  "/api/courses/runs/[runId]/week-plan": {
    reason:
      "The week plan's one route, from a programme's Weeks tab: add a week, add a break, move or remove one. It emails nobody; who may change it, every refusal of the owner's rule, the guide check and each move of a week's page with its history are executed by tests/course-week-plan.test.mjs.",
    coverWhen:
      "With a course hub spec that opens a draft run's Weeks tab before decision day as its lead: add a break after week 2, move it, remove it, and see the list after each reload.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/details": {
    reason:
      "An admin's save of the run's label, year, cohort and start date from a programme's Settings. It emails nobody; who may save, each check in order and the start date held once the groups have gone out are executed by tests/course-run-stands.test.mjs.",
    coverWhen:
      "With a course hub spec that opens a programme's Settings as an admin: save a new label, see it in the Course run section after a reload.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/new": {
    reason:
      "An admin's new run of the programme's course, named on the programme in the same transaction. It emails nobody; who may make one, each refusal in order, two presses at once and the fields against the older New run's are executed by tests/course-run-careful.test.mjs.",
    coverWhen:
      "With a course hub spec that opens, as an admin, the Settings of a programme that names no run: make a run, see it named after a reload.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/roles": {
    reason:
      "An admin taking one person off a run's track leads or run facilitators. It emails nobody; who may, one person on both lists, the last person and somebody not on the list are executed by tests/course-run-careful.test.mjs.",
    coverWhen:
      "With a course hub spec whose run names a track lead: remove them from the Course run section, see the list empty after a reload.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/arranging": {
    reason:
      "The programme's lead's arranging, which the lead opens with Suggest groups on People in groups, and again after a change. It writes nothing and asks Claude nothing; who may read it, that it carries nothing of Claude, Pangram or a week the lead may not read, and the lead's Apply through the site's own routes are executed by tests/course-hub-lead-arranging.test.mjs.",
    coverWhen:
      "With a course hub spec that signs in as a programme's lead, once the harness can make one (a lead must be SU-recognised committee, which the harness never makes).",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/circles": {
    reason:
      "Circles' arranging reading the run's groups, which an admin opens with Suggest groups on People in groups shown as Rings, and again after a change. It writes nothing; who may read it, who is on the screen and that a second Apply sends nothing are executed by tests/applications-circles.test.mjs, and that the lead reads the lead's own route instead by tests/course-hub-board-rings.test.mjs and tests/course-hub-lead-arranging.test.mjs.",
    coverWhen:
      "When the Rings spec (scripts/e2e-fixtures/course-hub-board-rings.mjs) is verified and also drives an admin's Suggest groups, which reads this route and asks the arrangement route for a suggestion without Claude.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/panel": {
    reason:
      "The person's panel on People in groups, read once a name is pressed, and at once when the board is shown as Rings, whose marks come from it alone. It writes and emails nothing; who may read it, what each reader is sent of each person (a week only where the application may be read, Claude and Pangram for admins alone) and every panel state are executed by tests/course-hub-board-panel.test.mjs, and what Rings draws from it for each reader by tests/course-hub-board-rings.test.mjs.",
    coverWhen:
      "With the groups page's spec after the hand-over, or the Rings spec (scripts/e2e-fixtures/course-hub-board-rings.mjs) once it is verified: press a name as the lead, see the week, move them from the panel, and see Claude and Pangram only as an admin.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/assessments": {
    reason:
      "The Claude and Pangram marks on a programme's list, and Claude's comparison of its applications or a question about them. The gate, the labels sent and the names put back are executed by tests/applications-assessment.test.mjs; a browser spec waits on the same fake as the assessment route.",
    coverWhen:
      "With the assessment route's spec: the admin's list shows the mark the fake left, and a lead's list has no Claude column.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/applications": {
    reason:
      "Application review: the list and the bulk decision behind this route are executed by tests/applications-review-routes.test.mjs, and no end-to-end fixture seeds an application form with sent applications yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form, which the first spec for the new applicant form needs before applications open on it.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]": {
    reason:
      "Application review: the one-application read behind this route, with its blind first review and its admin-only addresses, is executed by tests/applications-review-routes.test.mjs, and no end-to-end fixture seeds an application form yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form, which the first spec for the new applicant form needs before applications open on it.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/review": {
    reason:
      "Application review: saving a reviewer's own scores and comments is executed by tests/applications-review-routes.test.mjs, and no end-to-end fixture seeds an application form or a named reviewer yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form and name a reviewer on a programme, ahead of the first term reviewed on these screens.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/access-requirements": {
    reason:
      "An admin opening one applicant's access-requirements answer. Executed against an in-memory store by tests/applications-d2-zeta-access-requirements.test.mjs (every kind of account refused before anything is read, one log line for each open, an unsent draft not found), with no browser spec yet.",
    coverWhen:
      "With the review spec for the new form: an admin presses the button on one application and the log line is read back; a lead opens the same application and has no button.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/assessment": {
    reason:
      "An admin asking Claude and Pangram about one application calls two outside services that a browser spec must not spend money on or send fixture text to. The gate, what is sent and what is kept are executed by tests/applications-assessment.test.mjs.",
    coverWhen:
      "When the end-to-end harness can stand in for Anthropic and Pangram with a local fake, so an admin can press the button and read the stored read back.",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/decision": {
    reason:
      "Application review: a lead's decision and an admin's revocation are executed by tests/applications-review-routes.test.mjs, which also holds that neither touches the applicant's own document, and no end-to-end fixture seeds a programme lead yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form and name a lead on a programme, ahead of the first term decided on these screens.",
  },
  "/api/admissions/forms/terms": {
    reason:
      "A term whose courses each take their own applications: an admin makes an empty one and reads the answer on the screen in front of them, and tests/intakes-per-course-terms.test.mjs executes the route as an admin, a lead, a reviewer, a member, somebody signed out and a view-as session.",
    coverWhen:
      "When an admin screen makes a per-course term, because from then on it is a button somebody presses rather than a request nobody sends.",
  },
  "/api/admissions/forms/[roundId]/courses": {
    reason:
      "Adding a course to a per-course term writes its intake, its draft run and its side document in one transaction; tests/intakes-per-course-terms.test.mjs executes every refusal and the copy of the last intake's questions as every kind of caller.",
    coverWhen:
      "When an admin screen adds a course to a term, because from then on an intake made here is one applicants can be sent to.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/marker": {
    reason:
      "Whether an admin decides one application alone, asked by its page for the intake's lead or a reviewer: the showing recorded before the answer, the same answer for an admin and for nobody flagged, and the refusal when it cannot be recorded are executed by tests/intake-admin-first.test.mjs against the in-memory store, with the real route, as every kind of caller. The lead's page in tests/e2e-emulators/lead.spec.mjs asks it on every application it opens, and its seed holds no flag, so the spec meets only the answer with no marker.",
    coverWhen: "When the emulator seed holds a person with a Deprioritise flag who applied to an intake, and a spec opens that application as its lead and as a reviewer.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/marker": {
    reason:
      "Which of a lead's Ready to send rows an admin decides alone, worked out on the server from the lead's own list: the showing recorded before the answer, nothing recorded for an admin or a list with nobody flagged, and the refusal when it cannot be recorded are executed by tests/intake-admin-first.test.mjs against the in-memory store, with the real route.",
    coverWhen: "When the emulator seed holds a person with a Deprioritise flag whose decision waits in an intake's Ready to send, and a spec opens that list as the intake's lead.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/start-from": {
    reason:
      "Course hub: an admin's press that starts an intake from its course's intake on an earlier per-course term (its dates moved on to the term, its places, how people join and its weeks; nothing about a person), only into an intake with nothing of those set. Who may, what it copies, what it refuses to overwrite and what it leaves to be checked are executed by tests/intake-new-intake.test.mjs against the in-memory store, with the real route and writers.",
    coverWhen: "When the emulator seed holds a course with an intake on an earlier term and a new term to add it to, and a spec presses Start from.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake": {
    reason:
      "Configuring an intake of a per-course term (its dates, lead, places, timeline and whether it takes applications): admin only, executed by tests/intake-course-admin.test.mjs as an admin, a lead, a reviewer, a course author, a member, somebody signed out and a view-as session, with every refusal of opening applications.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term and a confirmation email test, and the first term is run on these screens.",
  },
  "/api/admissions/forms/[roundId]/review-settings": {
    reason:
      "Application review: the admin's switch is one boolean on the form, executed by tests/applications-review-routes.test.mjs with what it changes for every reviewer.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form with two reviewers' scores, so a spec can watch the switch change what the second one is shown.",
  },
  "/api/admissions/forms/[roundId]/pool": {
    reason:
      "Application system: /api/admissions/forms/[roundId]/pool is pressed by an admin picking what pooled applicants hear, who reads the result on the page it redraws; the writer and its gate are executed by tests/applications-decision-day-pool.test.mjs.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/api/admissions/forms/[roundId]/pool/note": {
    reason:
      "The personal note in a pooled applicant's invitation: who may save or draft one, that only a save reaches the email, what Claude is sent and that its draft is kept apart are executed by tests/applications-invite-notes.test.mjs.",
    coverWhen:
      "With the pooled applicants route above, when a whole decision day is rehearsed on dev and the harness can stand in for Anthropic.",
  },
  "/api/admissions/forms/[roundId]/send": {
    reason:
      "Application system: /api/admissions/forms/[roundId]/send publishes a term's outcomes and emails every applicant, so it must never be automated against a database other people are using; the send is executed by tests/applications-decision-day-send.test.mjs.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/api/admissions/forms/[roundId]/send/test": {
    reason:
      "Application system: /api/admissions/forms/[roundId]/send/test mails one decision-day email to the admin who asked, and the admin reads the result in their own inbox; the route is executed by tests/applications-decision-day-send.test.mjs.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/test-email": {
    reason:
      "Application system: /api/admissions/forms/[roundId]/programmes/[programmeId]/test-email mails one of a programme's decision emails to whoever asked, and they read the result in their own inbox; the route and its gate are executed as every kind of caller by tests/applications-decision-day-send.test.mjs.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]": {
    reason:
      "Application forms: /api/admissions/forms/[roundId]/programmes/[programmeId] is pressed by a programme's lead or an admin who reads the outcome on the screen in front of them, and tests/applications-editor-routes.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the first application form is opened to applicants, because from then on what a lead saves here is what real people are shown.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places": {
    reason:
      "Application forms: /api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places is pressed by an admin after decision day and answered on the page that called it; tests/applications-freed-places-offer.test.mjs executes it as every kind of caller across the window's edges, and tests/applications-freed-places-journey.test.mjs takes an accepted offer through Hand over, a placement and Publish.",
    coverWhen:
      "Before the first freed place is offered on the live site, alongside a spec for the hand-over and the allocation board, because that is the first time a changed outcome reaches a real person.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places/test": {
    reason:
      "Application forms: /api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places/test sends a test only to the address on the admin's own session; tests/applications-freed-places-offer.test.mjs executes it and the lock it unlocks.",
    coverWhen:
      "With the spec for the press above, because the test is the press's first step.",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/answer": {
    reason:
      "A person's own answer to an offer to co-facilitate, on their own page of an application to facilitate. tests/co-facilitator-offer.test.mjs executes it as the person and as everybody else: yes and participant, with a place and without, the place it writes as a place given by hand, the standing, the one email, a second answer and a view-as session.",
    coverWhen:
      "When the lead's journey offers co-facilitator to an applicant of its own: the applicant then answers on their page and reads the email in Mailpit.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/co-facilitators/[uid]/put-back": {
    reason:
      "Putting a co-facilitator back to a participant from the Co-facilitators list on an intake's Facilitators view, an admin's or the intake's lead's. tests/co-facilitator-offer.test.mjs executes it as every kind of caller, with the email it always sends read word for word.",
    coverWhen: "With the journey step for the answer above, once somebody has said yes to the offer.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/ask": {
    reason:
      "Course hub: asking one person to facilitate one group, pressed by a programme's lead or an admin on the Groups tab's Facilitators view. tests/course-hub-facilitator-asks.test.mjs executes it as every kind of caller, with the email it sends read word for word and counted against the button.",
    coverWhen:
      "When the end-to-end fixtures can seed a term after decision day whose form asked about facilitating, with somebody who said yes, and its programme's lead signed in.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/ask/test": {
    reason:
      "Course hub: the test of the ask's email, sent only to the address on the session of whoever asks; tests/course-hub-facilitator-asks.test.mjs executes it and the lock it unlocks.",
    coverWhen: "With the spec for the ask above, because the test is the ask's first step.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/case/draft": {
    reason:
      "Course hub: Draft with Claude beside the sentence that makes the case, an admin's, on the Groups tab's Facilitators view. tests/course-hub-facilitator-case-draft.test.mjs executes it as every kind of caller with Claude stubbed, and holds what Claude is sent and that nothing is stored.",
    coverWhen:
      "Never against a live model: an end-to-end run would send a real application to Anthropic. With a stubbed model, when the fixtures can seed a term after decision day with somebody who did not offer.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/remind": {
    reason:
      "Course hub: Remind on an ask nobody has answered, emailing only that person; tests/course-hub-facilitator-asks.test.mjs executes it as every kind of caller and holds its limits.",
    coverWhen: "With the spec for the ask above.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/training": {
    reason:
      "Course hub: the facilitators' training, a setting of the run on a programme's Settings tab; tests/course-hub-facilitator-asks.test.mjs executes it as every kind of caller, and what the email and the answer page then say.",
    coverWhen: "With the spec for the ask above, which sets the training before it asks.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups": {
    reason:
      "Course hub: Add a group, on a programme's Groups tab's Times view. tests/course-hub-times-actions.test.mjs executes it as every kind of caller, before Publish and after, and draws its dialog from the setup the page hands it.",
    coverWhen:
      "When a browser spec signs in as a programme's lead and adds a group from the Times view.",
  },
  "/api/courses/runs/[runId]/next-session": {
    reason:
      "Course hub: what Home's card for a member's next session can be told, the programme page's own server answers. tests/course-next-session-card.test.mjs executes it as the person, another member, a facilitator with no place, an admin and signed out, and draws Home's card and the programme page's from the same world and compares them. The browser specs that open Home as a member were changed with it and have not been run since.",
    coverWhen: "When a browser spec that signs in as a member and opens Home passes with this route answering its card.",
  },
  "/api/courses/requests/ask": {
    reason:
      "Ask the team: a member sending the people running NAISI a message. tests/course-ask-the-team.test.mjs executes it as a member, an admin, signed out and waiting, with the daily limit of five, the topics offered, the 2,000 characters, a message that belongs to no programme and the admins' email only for an admin who switched it on, under its cap; tests/course-ask-access-needs.test.mjs executes the access form's ask through it, with its refusals, the tick, the shared daily limit and an answer that never carries the words; tests/course-ask-the-team-from-the-card.test.mjs executes a message sent from an asked-again card (the course kept only for a sender the card is for, from their own records; every other course, and every access ask, no course). No browser spec signs in as a member and sends one, and no journey's world holds a participant with an asked-again card: no page presses the asking route yet, and no emulator step seeds an ask.",
    coverWhen:
      "When a browser spec signs in as a member, opens Ask the team from the foot of a page, sends a message and reads it under Your requests; and, for the card, when a journey's world holds a participant asked for a piece again (the staff's reading panel that asks, or a step that seeds an ask), so the spec opens Ask the team from the card, reads who it goes to and sends it. A message belongs to no run, so that spec's teardown has to delete it by askedByUid: a world's teardown deletes courseRequests by runId.",
  },
  "/api/courses/requests/[requestId]/team/take": {
    reason:
      "Ask the team: an admin saying they are dealing with a message. tests/course-ask-the-team.test.mjs executes it as an admin, the sender, a lead and signed out; tests/course-ask-the-team-from-the-card.test.mjs executes it on a message an asked-again card sent as each admin, that course's lead (admitted), every other kind of reader (refused), a lead who no longer stands and a view-as session. No browser spec takes one.",
    coverWhen: "When a browser spec signs in as an admin and presses Take it on a message to the team, and, for a message from an asked-again card, as that course's lead once a journey's world holds a participant with such a card.",
  },
  "/api/courses/requests/[requestId]/team/reply": {
    reason:
      "Ask the team: an admin replying to a message, which closes it and emails the person. tests/course-ask-the-team.test.mjs executes it as an admin, the sender, a lead and signed out, with the reply's rules, a second reply refused, the email's words and the reply then shown on the member's page; tests/course-ask-the-team-from-the-card.test.mjs executes the lead's reply to a message an asked-again card sent about their course, and every other reader refused. No browser spec replies to one.",
    coverWhen: "When a browser spec signs in as an admin, replies to a message a member sent, and the member reads the reply on Ask the team; and as that course's lead for a message from an asked-again card, once a journey's world holds a participant with such a card.",
  },
  "/api/courses/requests/[requestId]/team/open": {
    reason:
      "Ask the team, access needs: an admin opening what a member wrote, which records the opening in the same transaction. tests/course-ask-access-needs.test.mjs executes it as signed out, the sender, another member, the group's facilitator, the programme's lead, a view-as session, an admin who sent the ask and another admin, with a record that cannot be written (no words returned), and searches for the words in every answer, the pages it draws (the request page, Ask the team, the programme page, My programmes) and the register, roster and overview it reads for each caller, every email rendered as HTML and plain text, the email log rows a real send writes, every log line and every stored document but the ask. No browser spec opens one.",
    coverWhen:
      "When a browser spec signs in as a member, sends an access-needs ask from Ask the team, and an admin then opens it on its request's page and reads the words. The ask belongs to no run, so that spec's teardown has to delete it, and its record of the opening, by uid.",
  },
  "/(app)/ask-the-team": {
    reason:
      "Ask the team, the member's page: tests/course-ask-the-team.test.mjs draws it as a member with no place, a member with a told place (the way to another session and to the programme page) and with their own messages waiting and replied; tests/course-ask-access-needs.test.mjs draws it with an access-needs ask waiting and replied, listed as Access needs alone, never its words; tests/course-ask-the-team-from-the-card.test.mjs draws it opened from an asked-again card (who it goes to, for somebody the card is for, and exactly as from anywhere else for everybody else). No browser spec opens it, and no journey's world holds a participant with an asked-again card.",
    coverWhen: "When a browser spec signs in as a member, opens Ask the team from the foot of a page, sends a message and reads it under Your requests; and opens it from an asked-again card once a journey's world holds a participant asked for a piece again.",
  },
  "/api/courses/runs/[runId]/requests/visit": {
    reason:
      "Course hub: a member asking to go to another group's session in the week of their next session, from their own form. tests/course-visit-request.test.mjs executes it as the person, somebody with no place, a facilitator and signed out, with one request at a time, a full session, nothing to ask and the admins' email under its cap. No browser spec signs in as a member and asks.",
    coverWhen: "When a browser spec signs in as a member, opens Go to another session this week from the card and sends the request.",
  },
  "/api/courses/requests/[requestId]/visit/approve": {
    reason:
      "Course hub: an admin approving a member's request to go to another session, which arranges the visit through the staff visit's own writer in the same transaction. tests/course-visit-request.test.mjs executes it as an admin, the asker, a lead and signed out, with the count on the button and the over-the-limit warning checked at the press, and proves the visit written is the staff visit's own. No browser spec decides one.",
    coverWhen: "When a browser spec signs in as an admin and approves a member's request from its page on the Requests page.",
  },
  "/api/courses/requests/[requestId]/visit/decline": {
    reason:
      "Course hub: an admin declining a member's request to go to another session, with the reply. tests/course-visit-request.test.mjs executes it as an admin and as everybody it refuses, with the person's email. No browser spec decides one.",
    coverWhen: "When a browser spec signs in as an admin and declines a member's request from its page.",
  },
  "/api/courses/requests/[requestId]/visit/reply": {
    reason:
      "Course hub: an admin replying to a member's request to go to another session without deciding it. tests/course-visit-request.test.mjs executes it as an admin and as everybody it refuses, with the person's email and what the card then says. No browser spec replies to one.",
    coverWhen: "When a browser spec signs in as an admin and replies to a member's request without deciding it.",
  },
  "/api/courses/requests/[requestId]/visit/take": {
    reason:
      "Course hub: an admin saying they are dealing with a member's request to go to another session. tests/course-visit-request.test.mjs executes it as an admin and as everybody it refuses. No browser spec takes one.",
    coverWhen: "When a browser spec signs in as an admin and presses Take it on a member's request.",
  },
  "/api/courses/requests/[requestId]/visit/withdraw": {
    reason:
      "Course hub: a member withdrawing their own request to go to another session. tests/course-visit-request.test.mjs executes it as the asker, an admin and somebody else, while it waits, once decided and once it closed by itself. No browser spec signs in as a member and withdraws.",
    coverWhen: "When a browser spec signs in as a member with a request waiting and presses Withdraw the request on the card.",
  },
  "/api/courses/requests/[requestId]/visit/dismiss": {
    reason:
      "Course hub: a member dismissing the message that their request to go to another session was declined. tests/course-visit-request.test.mjs executes it as the asker and as everybody it refuses. No browser spec signs in as a member with a declined request.",
    coverWhen: "When a browser spec signs in as a member whose request was declined and presses Dismiss.",
  },
  "/(app)/learn/[runId]/another-session": {
    reason:
      "Course hub: a member's form for asking to go to another session this week, and the sentence it says when nothing can be asked. tests/course-visit-request.test.mjs draws it as the person, with the week's sessions, the places left and a full one, and as somebody it sends back to the programme page. On an intake's course the page is instead the week's other sessions to go to at once, with Go to this one (tests/course-four-choices-pages.test.mjs draws that branch: the person, a full session, somebody asked to accept their group, the terms unread). No browser spec opens either.",
    coverWhen:
      "When a browser spec signs in as a member and opens the form from the card on Home or the programme page, and one seeds an intake's course with sessions and opens the page from the card's Can't make it.",
  },
  "/api/courses/runs/[runId]/requests/move": {
    reason:
      "Course hub: a member asking to change group for good, from their own form. tests/course-move-request.test.mjs executes it as the person, a facilitator, an admin with no place, a seat Publish has not told and signed out, with one request at a time across kinds, a full group, every group full, the reason needed, the admins' email, its switch and its daily cap. No browser spec signs in as a member and asks.",
    coverWhen: "When a browser spec signs in as a member, opens Change group for good from the programme page and sends the request.",
  },
  "/api/courses/requests/[requestId]/move/approve": {
    reason:
      "Course hub: an admin approving a member's request to change group, which makes the move through the staff move's own writer in the same transaction. tests/course-move-request.test.mjs executes it as an admin, the asker, a programme's lead, another member and signed out, with the week and the count on the button checked at the press, a group that filled since, a week the rule refuses, a withdraw that landed first, a withdraw or another admin's decision that lands inside the move's own transaction, a second approval, and every state in which the request went by itself, and proves the move written is the staff move's own. No browser spec decides one.",
    coverWhen: "When a browser spec signs in as an admin and approves a member's request to change group from its page.",
  },
  "/api/courses/requests/[requestId]/move/decline": {
    reason:
      "Course hub: an admin declining a member's request to change group, with the reply. tests/course-move-request.test.mjs executes it as an admin (with and without a reply), the asker, a programme's lead, another member and signed out, with the person's email, and once the request went by itself in each way it can. No browser spec decides one.",
    coverWhen: "When a browser spec signs in as an admin and declines a member's request to change group from its page.",
  },
  "/api/courses/requests/[requestId]/move/reply": {
    reason:
      "Course hub: an admin replying to a member's request to change group without deciding it. tests/course-move-request.test.mjs executes it as an admin, twice, the asker, a programme's lead, another member and signed out, with the person's email and what the card then says. No browser spec replies to one.",
    coverWhen: "When a browser spec signs in as an admin and replies to a member's request to change group without deciding it.",
  },
  "/api/courses/requests/[requestId]/move/take": {
    reason:
      "Course hub: an admin saying they are dealing with a member's request to change group. tests/course-move-request.test.mjs executes it as an admin, the asker, a programme's lead, another member and signed out. No browser spec takes one.",
    coverWhen: "When a browser spec signs in as an admin and presses Take it on a member's request to change group.",
  },
  "/api/courses/requests/[requestId]/move/withdraw": {
    reason:
      "Course hub: a member withdrawing their own request to change group. tests/course-move-request.test.mjs executes it as the asker, an admin, another member and signed out, while it waits, once withdrawn, once an admin declined it, and once a staff move or any other state made it moot. No browser spec signs in as a member and withdraws.",
    coverWhen: "When a browser spec signs in as a member with a request to change group waiting and presses Withdraw the request on the programme page.",
  },
  "/api/courses/requests/[requestId]/move/dismiss": {
    reason:
      "Course hub: a member dismissing the message that their request to change group was declined. tests/course-move-request.test.mjs executes it as the asker, twice, an admin and another member. No browser spec signs in as a member with a declined request.",
    coverWhen: "When a browser spec signs in as a member whose request to change group was declined and presses Dismiss.",
  },
  "/(app)/learn/[runId]/change-group": {
    reason:
      "Course hub: a member's form for asking to change group for good, and what it says when nothing can be asked. tests/course-move-request.test.mjs draws it as the person, with the groups with a place, a full group left out, every group full and a request of the other kind waiting, and as an admin it sends back to the programme page. No browser spec opens it.",
    coverWhen: "When a browser spec signs in as a member and opens the form from the programme page.",
  },
  "/api/courses/runs/[runId]/visit/cancel": {
    reason:
      "Course hub: the person cancelling a visit staff arranged for them, from their programme page. tests/course-visit.test.mjs executes it as the person, somebody else and signed out, before and after the earlier of the two sessions starts, with what it takes off the host's register and who it emails. No member signs in on the verified browser spec scripts/e2e-fixtures/course-hub-visit.mjs, which arranges and calls off a visit as staff.",
    coverWhen: "When a browser spec signs in as the person a visit was arranged for and cancels it from their programme page.",
  },
  "/api/courses/runs/[runId]/swap": {
    reason:
      "Course hub: the person going to another group's session for one week on an intake's course, at once. tests/course-four-choices.test.mjs executes it as the person, a facilitator holding a place, somebody asked to accept their group, another member, the course's lead, an admin, a view-as session and signed out, with what it writes, who it emails and the refusals. No browser spec seeds an intake's course with sessions.",
    coverWhen: "When a browser spec seeds an intake's course with two groups' sessions and presses Go to this one on a participant's session card.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room": {
    reason:
      "Course hub: a group's weekly room, from the Room panel of the group's page and beside its campus on Circles. tests/course-group-room-field.test.mjs executes it as every kind of caller, with what it writes and what it leaves alone.",
    coverWhen: "When the groups-go-out spec sets a group's room on the group's page before it presses Publish.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/places": {
    reason:
      "Course hub: a group's own places, from the group's page under its programme. tests/course-group-places-and-name.test.mjs executes it as every kind of caller, with each refusal (the capacity rule, the people in the group, a freed place offered and not answered, a group already below its people), the History row it writes and the transaction's own count. No browser spec opens the Places panel.",
    coverWhen: "When a browser spec opens a group's page as the programme's lead and changes its places.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/name": {
    reason:
      "Course hub: renaming a group, from the group's page under its programme. tests/course-group-places-and-name.test.mjs executes it as every kind of caller, with each refusal (blank, too long, another live group's name, an archived group), the History row it writes and the transaction's own read of the run's groups. No browser spec opens the Name panel.",
    coverWhen: "When a browser spec opens a group's page as the programme's lead and renames the group.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/campus": {
    reason:
      "Course hub: a group's campus, from the Room panel of the group's page under a programme's Groups tab. tests/course-hub-time-answer.test.mjs executes it as every kind of caller, before Publish and after, with the board's columns carrying it.",
    coverWhen: "When the groups-go-out spec sets a group's campus on the group's page before it presses Publish.",
  },
  "/api/courses/runs/[runId]/enrolments/[uid]/time-answer": {
    reason:
      "Course hub: They meant some weeks, under a No, I need a different time on the allocation board's card and in Circles, for an admin or the programme's lead. tests/course-hub-time-answer.test.mjs executes both handlers as every kind of caller, with the registers and the audit row it writes and every refusal.",
    coverWhen:
      "When a browser spec signs in as an admin or the programme's lead, opens a can't on the board and saves They meant some weeks.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/time": {
    reason:
      "Course hub: a group's day and start, from Change and Use for a group on a programme's Times view. tests/course-hub-times-actions.test.mjs executes it as every kind of caller, before Publish has told anybody and after, with a press of Publish landing between its read and its write.",
    coverWhen:
      "When the groups-go-out spec changes a group's time on the Times view before it presses Publish.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind": {
    reason:
      "Course hub: Remind on the Check-ins view's table of the week's sessions, an admin's press; tests/surveys-check-ins-week.test.mjs executes it as every kind of caller, with the count it must match, what is left to do (the register, the check-in while its facilitators can still open it), once a session a day, a failed send given back, and the facilitators' email rendered.",
    coverWhen:
      "When the end-to-end fixtures can seed a session that has ended with its register unfinished and its check-in not opened, so an admin can press Remind on the table and the facilitator's email can be read from the suite's mail catcher.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask": {
    reason:
      "Ask N people on an intake's When people are free, an admin's or the intake's lead's press; tests/intake-when-free.test.mjs executes it as every kind of caller, with the count it must match, the day groups go out (not set, passed), the test that comes first, two presses at once, the caps of one a day and three in all, and the email's words.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose run has a day for its groups to go out and people holding a place who have not confirmed their week, with its lead signed in and the suite's mail catcher reading the email.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/test": {
    reason:
      "Send a test to me before Ask N people, an admin's or the intake's lead's press; tests/intake-when-free.test.mjs executes it as every kind of caller, to the caller's own address only, and the record it leaves.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with people holding a place, with its lead signed in and the suite's mail catcher reading the test.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/hold": {
    reason:
      "Hold back for now and Stop holding back on an intake's placing board, an admin's or the intake's lead's press; tests/intake-placing-board.test.mjs executes it as every kind of caller, with the card and the foot it changes, a hold ended by placing, the refusals and the limit of fifty.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with people holding a place and a run with groups, so a browser spec can open the placing board as its lead, press a name and hold them back.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/weeks": {
    reason:
      "The week in the placing board's panel, read when a panel first opens, for an admin or the intake's lead; tests/intake-placing-board.test.mjs executes it as every kind of caller, the usual week first and the week sent after it.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose people hold places with saved weeks, so a browser spec can open the placing board as its lead and press a name.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere": {
    reason:
      "Ask if they can get elsewhere in the placing board's panel, an admin's or the intake's lead's press for one person with no group possible at their campus; tests/intake-placing-board.test.mjs executes it as every kind of caller, with the test first, two presses at once, the caps, the refusal where it does not hold and the email's words.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with somebody alone at their campus, with its lead signed in and the suite's mail catcher reading the email.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere/test": {
    reason:
      "Send a test to me before Ask if they can get elsewhere, an admin's or the intake's lead's press; tests/intake-placing-board.test.mjs executes it, to the caller's own address only, and the record it leaves.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with somebody alone at their campus, with its lead signed in and the suite's mail catcher reading the test.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/slot": {
    reason:
      "Who could come to a new group, read by the placing board's Start a group dialog each time its day, times or campus change, for an admin or the intake's lead; tests/intake-start-group.test.mjs executes it as every kind of caller, its count against the board's grid slot by slot, and the fields it answers.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose people hold places with saved weeks and campuses, so a browser spec can open the placing board as its lead and press a free hour.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/start": {
    reason:
      "Start the group in the placing board's dialog, an admin's or the intake's lead's press; tests/intake-start-group.test.mjs executes it as every kind of caller through the real facilitators and allocate routes, with what it makes, each refusal, a facilitator and a placement that do not go, and that nobody is emailed.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with people holding a place and a run with groups, so a browser spec can open the placing board as its lead, press a free hour and start a group.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add": {
    reason:
      "Add somebody on an intake's People tab, an admin's or the intake's lead's press; tests/intake-add-by-hand.test.mjs executes it as every kind of caller, with the record, the run's row and seat, the email in each form, every refusal, the warnings and their yes, two presses at once and the marker.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with a run and groups and an account on nothing, so a browser spec can open its People tab as its lead, find them and add them.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/find": {
    reason:
      "Finding an account in Add somebody, for an admin or the intake's lead; tests/intake-add-by-hand.test.mjs executes it as every kind of caller, by name and by address, with the four fields each person found carries.",
    coverWhen: "With the spec that adds somebody by hand: the dialog's box asks it as the lead types.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/test": {
    reason:
      "Send me the test in Add somebody, before either of its emails can go, an admin's or the intake's lead's press; tests/intake-add-by-hand.test.mjs executes it as every kind of caller, to the caller's own address only, and the record it leaves.",
    coverWhen: "With the spec that adds somebody by hand: the lead tests the email before adding with it, read from the suite's mail catcher.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/join-link": {
    reason:
      "No account? Send them a link to join first, an admin's or the intake's lead's press; tests/intake-add-by-hand.test.mjs executes it as every kind of caller, with the email's words and the one a day for one address and one course.",
    coverWhen: "When the end-to-end fixtures can read the suite's mail catcher for an address with no account.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/remind": {
    reason:
      "Course hub: Remind on the Overview's card of who has not said when they are free; tests/course-hub-get-ready.test.mjs executes it as every kind of caller, with the count it must match, once a person a day, and a failed send given back.",
    coverWhen:
      "When the end-to-end fixtures can seed a fellowship whose people sent the form with no week painted, with its lead signed in and the suite's mail catcher reading the reminder.",
  },
  "/api/admissions/forms/[roundId]/sets": {
    reason:
      "Application forms: /api/admissions/forms/[roundId]/sets is pressed by an admin who reads the outcome on the screen in front of them, and tests/applications-editor-routes.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the first application form is opened to applicants, because from then on what an admin saves here is what real people are asked.",
  },
  "/api/admissions/forms/[roundId]/sets/[setId]": {
    reason:
      "Application forms: /api/admissions/forms/[roundId]/sets/[setId] is pressed by an admin who reads the outcome on the screen in front of them, and tests/applications-editor-routes.test.mjs executes it as every kind of caller, the lock included.",
    coverWhen:
      "When the first application form is opened to applicants, because from then on what an admin saves here is what real people are asked.",
  },
  "/api/admissions/forms/[roundId]/status": {
    reason:
      "The application form's lifecycle: every move, every refusal and the readiness list behind this route are executed by tests/applications-wave-e1-status-route.test.mjs against an in-memory database, and no end-to-end fixture seeds an application form yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an application form, which the first spec for the new applicant form needs: that spec has to open a form before anybody can apply to it.",
  },
  "/api/admissions/rounds/[roundId]/apply/stage/[stageId]": {
    reason:
      "Admissions: /api/admissions/rounds/[roundId]/apply/stage/[stageId] is pressed by a reviewer or an admin who reads the outcome on the console.",
    coverWhen:
      "When a round runs with a reviewer other than the admin who runs it, so a release lands on somebody else's screen before anybody has read it.",
  },
  "/api/admissions/rounds/[roundId]/reminders/send-now": {
    reason:
      "Admissions: /api/admissions/rounds/[roundId]/reminders/send-now is pressed by a reviewer or an admin who reads the outcome on the console.",
    coverWhen:
      "When a round runs with a reviewer other than the admin who runs it, so a release lands on somebody else's screen before anybody has read it.",
  },
  "/api/admissions/rounds/[roundId]/stages": {
    reason:
      "Admissions: /api/admissions/rounds/[roundId]/stages is pressed by a reviewer or an admin who reads the outcome on the console.",
    coverWhen:
      "When a round runs with a reviewer other than the admin who runs it, so a release lands on somebody else's screen before anybody has read it.",
  },
  "/api/admissions/rounds/[roundId]/stages/[stageId]/release": {
    reason:
      "Admissions: /api/admissions/rounds/[roundId]/stages/[stageId]/release is pressed by a reviewer or an admin who reads the outcome on the console.",
    coverWhen:
      "When a round runs with a reviewer other than the admin who runs it, so a release lands on somebody else's screen before anybody has read it.",
  },
  "/api/auth/google/callback": {
    reason:
      "Google sign-in is not automatable by design: GIS refuses the interception a script would need, as src/auth/signInWithGoogle.ts documents.",
    coverWhen:
      "Never automated: keep Google sign-in on the manual smoke pass before every dev to main merge.",
  },
  "/api/auth/session/clear": {
    reason:
      "The clear route drops a stale cookie for a session the client can no longer repair, a branch a healthy run never reaches.",
    coverWhen:
      "When a member reports a stuck session again, which is the symptom this route exists to clear.",
  },
  "/api/collaborators": {
    reason:
      "Admin CRUD: /api/collaborators answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/collaborators/[id]": {
    reason:
      "Admin CRUD: /api/collaborators/[id] answers one admin's deliberate press, and its failure lands on that admin's own screen.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/courses/[courseId]/testimonials": {
    reason:
      "Admin CRUD: /api/courses/[courseId]/testimonials lists and adds an admin's testimonials, and tests/course-testimonials.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the course page's row of testimonials is mounted on the public page, because a wrong quote or a shown line the person withdrew is then read by every visitor.",
  },
  "/api/courses/[courseId]/testimonials/order": {
    reason:
      "Admin CRUD: /api/courses/[courseId]/testimonials/order sets the order they drift past in, and tests/course-testimonials.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the course page's row of testimonials is mounted on the public page, because a wrong quote or a shown line the person withdrew is then read by every visitor.",
  },
  "/api/courses/[courseId]/testimonials/[testimonialId]": {
    reason:
      "Admin CRUD: /api/courses/[courseId]/testimonials/[testimonialId] changes or deletes one, and tests/course-testimonials.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When the course page's row of testimonials is mounted on the public page, because a wrong quote or a shown line the person withdrew is then read by every visitor.",
  },
  "/api/courses/[courseId]/kind-and-colour": {
    reason:
      "Courses: /api/courses/[courseId]/kind-and-colour is admin-only, sets two fields on a course, and tests/intakes-per-course-terms.test.mjs executes it as every kind of caller.",
    coverWhen:
      "When an admin screen sets a course's kind and colour, because from then on a course is added to a term only after somebody presses it.",
  },
  "/api/courses/[courseId]/crest": {
    reason:
      "Courses: /api/courses/[courseId]/crest is admin-only, sets one mark beside a course's name, and is answered on the screen that called it.",
    coverWhen:
      "When a programme's crest is first changed while its members are on the run, because a wrong mark is then seen by people who did not choose it.",
  },
  "/api/courses/[courseId]/destroy": {
    reason:
      "Destroy protocol: /api/courses/[courseId]/destroy removes a whole course or run, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/courses/[courseId]/destroy-manifest": {
    reason:
      "Destroy protocol: /api/courses/[courseId]/destroy-manifest removes a whole course or run, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/courses/[courseId]/facilitator-guide": {
    reason:
      "Facilitator guide: /api/courses/[courseId]/facilitator-guide lists a course's facilitator guide by its titles for a facilitator's Home, and every answer it gives is driven as each kind of caller in tests/course-facilitator-guide.test.mjs.",
    coverWhen:
      "When a browser spec signs in as a group's facilitator, because Home's link is the only way a facilitator meets this route.",
  },
  "/api/courses/[courseId]/facilitator-guide/[slot]": {
    reason:
      "Course hub: /api/courses/[courseId]/facilitator-guide/[slot] loads a course's facilitator guide for admins, every place, and for the lead of a programme naming a live run of it, a week's session plan and notes alone (the Weeks tab's guide box), and every answer it gives is driven as each kind of caller in tests/course-facilitator-guide.test.mjs and, as the lead, in tests/course-hub-weeks-tab-week.test.mjs.",
    coverWhen:
      "When a browser spec signs in as a programme's lead and loads a week's session plan from the Weeks tab, because a mistake then reaches a run's facilitators before an admin sees it.",
  },
  "/api/courses/[courseId]/facilitator-guide/printables/pdf": {
    reason:
      "Facilitator guide: /api/courses/[courseId]/facilitator-guide/printables/pdf draws a course's printables as an A4 PDF on request for the guide's readers, and every answer it gives (the PDF, the calm sentence, the way to sign in, the sentences for a session the course does not have) is driven as each kind of caller in tests/course-facilitator-guide-printables.test.mjs, which also holds its bytes to the renderer's.",
    coverWhen:
      "When a browser spec signs in as a group's facilitator and presses a download on the Printables page, because a file the browser saves is the one thing a server-side test never sees arrive.",
  },
  "/api/courses/[courseId]/page": {
    reason:
      "Courses: /api/courses/[courseId]/page is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/[courseId]/page/generate-themes": {
    reason:
      "Courses: /api/courses/[courseId]/page/generate-themes is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/[courseId]/publish": {
    reason:
      "Courses: /api/courses/[courseId]/publish is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/[courseId]/rubric": {
    reason:
      "Course authoring: an admin sets a course's rubric for written answers by pasting or typing its table; every answer it gives is driven as each kind of caller in tests/course-hub-written-answers.test.mjs.",
    coverWhen:
      "When a browser spec pastes a rubric into a course's details and reads it on the course's Start here, where it stays as guidance for writing.",
  },
  "/api/courses/[courseId]/routes": {
    reason:
      "Course authoring: /api/courses/[courseId]/routes sets a course's routes and deadlines, an admin's job, answered on the course page's card that called it; reading, saving, taking off and every refusal are driven as each kind of caller in tests/course-routes-and-deadlines.test.mjs.",
    coverWhen:
      "When a lead or a facilitator can change a course's routes, or a browser spec loads week 6 of a run whose course has them, because a mistake then reaches a run's people before an admin sees it.",
  },
  "/api/courses/[courseId]/predictions": {
    reason:
      "Course authoring: /api/courses/[courseId]/predictions sets a course's sealed predictions card, an admin's job, answered on the course page's card that called it; reading, saving, taking off and every refusal are driven as each kind of caller in tests/course-hub-sealed-predictions.test.mjs.",
    coverWhen:
      "When a browser spec pastes a card into a course's details and a member then fills it in on week 1, because a mistake then reaches a run's people before an admin sees it.",
  },
  "/api/courses/[courseId]/templates": {
    reason:
      "Courses: /api/courses/[courseId]/templates is staff-facing, taken deliberately, and answered on the screen that called it. Listed and saved from the Weeks tab's copy page as well: every caller, the programme's lead's list for the run their programme names, and that a saved template holds nobody's work are executed by tests/course-hub-weeks-templates.test.mjs.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/calendar": {
    reason:
      "Course hub: a person's own calendar link, made on their first ask, the same after, and replaced on request; tests/course-hub-calendar-link.test.mjs executes the handler as every kind of caller, its four targets, replacing and deletion with the account.",
    coverWhen:
      "When the end-to-end fixtures can seed a run Publish has told, with a member signed in to open Add to calendar on their programme page.",
  },
  "/api/courses/calendar/[token]/sessions.ics": {
    reason:
      "Course hub: the calendar a person's link fills, fetched with no session; tests/course-hub-calendar-feed.test.mjs fetches it for every kind of person and every change to a session, reads it as strictly as RFC 5545 asks, and finds no meeting link, address or other group in it.",
    coverWhen:
      "When the end-to-end fixtures can seed a run Publish has told, and a spec can fetch the link a member's dialog shows.",
  },
  "/api/courses/exercise-responses/[responseId]/review": {
    reason:
      "Learn hub: /api/courses/exercise-responses/[responseId]/review belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/groups/[groupId]/email": {
    reason:
      "Courses: /api/courses/groups/[groupId]/email is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/groups/[groupId]/exercises": {
    reason:
      "Learn hub: /api/courses/groups/[groupId]/exercises belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/groups/[groupId]/notice": {
    reason:
      "Courses: /api/courses/groups/[groupId]/notice is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/groups/[groupId]/pace": {
    reason:
      "Courses: /api/courses/groups/[groupId]/pace is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/requests/emails": {
    reason:
      "Course hub: an admin's own switch for the email that a request to be excused has arrived. tests/course-excused-weeks.test.mjs executes it as every kind of caller, with the field it writes and who is then emailed; the excused weeks spec reads the switch on the Requests page and leaves it alone, because pressing it would change the setting of the harness's one admin account for every spec after it.",
    coverWhen: "When the harness has an admin account of its own to spare, so a spec can switch it off and back on without touching another spec's mail.",
  },
  "/api/courses/groups/[groupId]/attendance/line": {
    reason:
      "Course hub: one line of a register on an intake's course, saved with one of six answers, a note on a line, held online for everybody or everyone else is here. The register's page on an intake's course draws it (src/features/courses/sessionRegister/), but no browser journey takes that register yet: the emulator world has no course under way, with groups, people placed and told and a session that has started, for a journey to take a register in. tests/course-register-line.test.mjs executes the route as every kind of caller on an intake's course, with a register of the combined form beside it, and tests/session-register.test.mjs holds what the page sends it.",
    coverWhen: "When the emulator world has an intake's course under way (its groups, people placed and told, a session that has started): the register's journey then takes a register through this route.",
  },
  "/api/courses/groups/[groupId]/cant-make-it": {
    reason:
      "Course hub: the instant Can't make it, which records somebody as excused on the spot. Somebody taking part now asks an admin instead (the excused weeks spec drives that), so only a facilitator who holds a place in the group they run says it; anybody else taking part is refused in one sentence, and may still take back a line they wrote before. tests/course-session-cant-make-it.test.mjs executes it as every kind of caller, with the refusal, the line it writes, its take-back and the line an approval wrote that it leaves alone.",
    coverWhen:
      "When a browser spec seats a facilitator in the group they run, or the route goes once the instant button has settled.",
  },
  "/api/courses/groups/[groupId]/remove": {
    reason:
      "Removing an intake's empty group from its placing board, and its GET, whether removing it would delete it: asked and pressed as every kind of caller, with every record that keeps a group (a seat now or once, a register, a marker, a history row, each kind of record the run's destroy counts) on its own, against the real route by tests/intake-send-groups.test.mjs, which also holds that a group is deleted nowhere else. No spec opens an intake's placing board.",
    coverWhen: "When a browser spec drives an intake's placing board, the term the owner first places an intake on.",
  },
  "/api/courses/groups/[groupId]/archive": {
    reason:
      "Archiving or restoring a group, from the group's page (an admin or the programme's lead) and the older run editor's switch (an admin), and its GET, the restore question All groups reads as its Restore is pressed (asked as every kind of caller by tests/course-hub-sessions-pages.test.mjs, its words against the archived page's): pressed as every kind of caller and in every state it refuses (a run that is over or being destroyed, the run's last live group, people still in it, a freed place unanswered, a move, a visit or a given cover still to come, an unfinished register, another live group with the name) against the real route by tests/course-group-archive.test.mjs, which also restores a group whose facilitator now sits elsewhere and holds every route behind the six rows to refusing an archived group; the page's question, its archived state and the facilitator's sentence by tests/course-group-page.test.mjs; and the four fields' pins by scripts/rules-tests/tests/course-group-archived.test.mjs. No spec archives a group, and no verified spec reaches the group's page with a group it could empty.",
    coverWhen: "When a browser spec drives a programme's group page through a term's end with an emptied group, the term the owner first archives groups in.",
  },
  "/api/courses/groups/[groupId]/rooms-email": {
    reason:
      "Emailing a group its rooms for the rest of term, by hand from the term's rooms: pressed as every caller against the real route, its audience, caps, notice door and templates by tests/course-term-rooms-email.test.mjs, words checked over the rendered email. The term's rooms has no verified browser spec to extend: course-hub-week-rooms has not had its first green run.",
    coverWhen: "When course-hub-week-rooms is verified: a step that presses one group's button and reads the email in Mailpit then goes into it, in the same diff as this entry goes.",
  },
  "/api/courses/groups/[groupId]/session": {
    reason:
      "Courses: /api/courses/groups/[groupId]/session is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/groups/[groupId]/weeks/[weekId]": {
    reason:
      "Learn hub: /api/courses/groups/[groupId]/weeks/[weekId] belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/groups/[groupId]/weeks/[weekId]/blocks": {
    reason:
      "Course hub: a week for one group by Markdown round trip, for admins and the programme's lead on any group of the run and a group's facilitators on their own; every caller, the copy made through templateWeekFields with its ids kept, the count of the group's answers and that no other week is written are executed by tests/course-hub-weeks-tab-groups.test.mjs.",
    coverWhen:
      "When a browser spec signs in as a group's facilitator, changes a week for their group, and a member of that group and one of another group each open it.",
  },
  "/api/courses/groups/[groupId]/weeks/[weekId]/fork": {
    reason:
      "Learn hub: /api/courses/groups/[groupId]/weeks/[weekId]/fork belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/progress/[progressId]/moderate": {
    reason:
      "Learn hub: /api/courses/progress/[progressId]/moderate belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/runs/[runId]/applications": {
    reason:
      "Courses: /api/courses/runs/[runId]/applications is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/applications/mine": {
    reason:
      "Courses: a person's own application to a run, for the run's own apply form on the course's apply page. tests/course-own-application.test.mjs executes it signed out, as every kind of account with a row, with none, with a row at their id that names somebody else and with an id that addresses nothing, and holds its answer to the projection's five keys. No browser spec opens a run's own apply page.",
    coverWhen:
      "When a browser spec signs in as a member who has applied to a run through its own form and opens that course's apply page, and reads the status card.",
  },
  "/api/courses/runs/[runId]/applications/[uid]/decide": {
    reason:
      "Courses: /api/courses/runs/[runId]/applications/[uid]/decide is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/applications/[uid]/notes": {
    reason:
      "Courses: /api/courses/runs/[runId]/applications/[uid]/notes is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/apply": {
    reason:
      "Courses: /api/courses/runs/[runId]/apply is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/apply-template": {
    reason:
      "Courses: /api/courses/runs/[runId]/apply-template is staff-facing, taken deliberately, and answered on the screen that called it. Its fill, which the Weeks tab's copy page always asks for and the programme's lead may: every caller, an empty run, written, titled-only and group-copied weeks left as they are, a started run, a longer template and the same copy twice are executed by tests/course-hub-weeks-templates.test.mjs.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/archive": {
    reason:
      "Courses: /api/courses/runs/[runId]/archive is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/clone-weeks": {
    reason:
      "Learn hub: /api/courses/runs/[runId]/clone-weeks belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/runs/[runId]/comments": {
    reason:
      "Courses: /api/courses/runs/[runId]/comments is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/destroy": {
    reason:
      "Destroy protocol: /api/courses/runs/[runId]/destroy removes a whole course or run, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/courses/runs/[runId]/destroy-manifest": {
    reason:
      "Destroy protocol: /api/courses/runs/[runId]/destroy-manifest removes a whole course or run, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/worksheets/circulations/[circulationId]/destroy": {
    reason:
      "Destroy protocol: /api/worksheets/circulations/[circulationId]/destroy removes a whole circulation with everything under it, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/worksheets/circulations/[circulationId]/destroy-manifest": {
    reason:
      "Destroy protocol: /api/worksheets/circulations/[circulationId]/destroy-manifest removes a whole circulation with everything under it, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/admissions/rounds/[roundId]/destroy": {
    reason:
      "Destroy protocol: /api/admissions/rounds/[roundId]/destroy removes a whole admission round with its applications and reviews, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/admissions/rounds/[roundId]/destroy-manifest": {
    reason:
      "Destroy protocol: /api/admissions/rounds/[roundId]/destroy-manifest removes a whole admission round with its applications and reviews, and must never be automated against a database other people are using.",
    coverWhen:
      "Never automated here: cover it by hand against the written destroy checklist before an archive.",
  },
  "/api/courses/runs/[runId]/email": {
    reason:
      "Courses: /api/courses/runs/[runId]/email is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/enrol-mode": {
    reason:
      "Courses: /api/courses/runs/[runId]/enrol-mode is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/enrolments/[uid]/reinstate": {
    reason:
      "Courses: /api/courses/runs/[runId]/enrolments/[uid]/reinstate is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/exercises/[exerciseId]/submit": {
    reason:
      "Learn hub: /api/courses/runs/[runId]/exercises/[exerciseId]/submit belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/runs/[runId]/allocation/publish/notes": {
    reason:
      "Course hub: the read and the writes behind Outside the times they gave on Publish's own page; tests/course-publish-outside-notes.test.mjs executes it as every kind of caller and holds that the lead is sent no week and no draft.",
    coverWhen: "With the spec for Publish's own page, which opens it.",
  },
  "/api/courses/runs/[runId]/allocation/publish/preview": {
    reason:
      "Course hub: the read behind Publish's own page's two emails; tests/course-hub-get-ready.test.mjs executes it as every kind of caller and holds each email it shows to be, byte for byte, the one the press then sends.",
    coverWhen:
      "With the spec above for Publish's own page, which opens it.",
  },
  "/api/courses/runs/[runId]/facilitators/asking": {
    reason:
      "Course hub: the read behind the Groups tab's Facilitators view. tests/course-hub-facilitator-asks.test.mjs executes it as every kind of caller and holds that it carries no address; the groups-go-out spec opens the view, and so this read, but does not yet list it among what it covers.",
    coverWhen:
      "When the groups-go-out spec, or the spec for the ask above, lists it among what it covers after a run that passed in CI.",
  },
  "/api/courses/facilitator-asks/[askId]/answer": {
    reason:
      "Course hub: the yes or no of the person asked to facilitate, on their own page. tests/course-hub-facilitator-asks.test.mjs executes it as every kind of caller, yes appointing them through the group's own appointment code and a late answer refused.",
    coverWhen:
      "With the spec for the ask above: the person asked signs in, opens the page from the email and says yes.",
  },
  "/api/courses/runs/[runId]/fill-in-boxes": {
    reason:
      "Course hub: one person's fill-in boxes, read by their group's facilitators, the programme's lead and admins (a facilitator's own by the lead and admins); every caller is executed by tests/course-hub-week-six.test.mjs. No page reads it yet: the facilitator's and the lead's pages that will are later pieces.",
    coverWhen:
      "When the page that shows a facilitator or a lead somebody's action plan exists and a browser spec opens it.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/submit": {
    reason:
      "Course hub: the week's old Submit, kept only for a week page opened before each written answer had its own Send: it sends every written answer of the week that has words and is within its limit, stamps the press, and closes nothing. No page in this tree presses it any more. Who may press it, what it sends and that it shuts nothing are executed by tests/course-week-work.test.mjs and tests/course-hub-written-answers.test.mjs against the real route.",
    coverWhen:
      "Never by a browser: no page draws it. When the route is removed, its entry goes with it.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/reopen": {
    reason:
      "Course hub: the old Reopen, kept only for a page opened before weeks stayed open: it asks its one gate, writes nothing and answers that weeks no longer lock. No page in this tree draws a Reopen any more. Its gate and that it writes nothing are executed by tests/course-week-work.test.mjs and pinned in tests/privacy-policy.test.mjs.",
    coverWhen:
      "Never by a browser: no page draws it. When the route is removed, its entry goes with it.",
  },
  "/api/courses/runs/[runId]/fill-in-boxes/[boxId]": {
    reason:
      "Course hub: a fill-in box on a week written as blocks (week 6's action plan), saved as the person types; who writes, who is refused and what a box keeps are executed by tests/course-hub-week-six.test.mjs; typed in a browser on the preview kit at 390, saved, reloaded and read back.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, opens week 6 written as blocks, writes in a box of the plan, reloads and reads it back.",
  },
  "/api/courses/runs/[runId]/link-boxes/[boxId]": {
    reason:
      "Course hub: a link box in a week's section, saved as the person types its one link; who writes, who is refused, the link check and the course's closing rule are executed by tests/course-week-task-routes.test.mjs through the real route and the week page.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, opens a week whose section holds a link box, pastes a link, reloads and reads it back.",
  },
  "/api/courses/runs/[runId]/tasks/[taskId]": {
    reason:
      "Course hub: a task's link and short answer, saved as the person types; who writes, who is refused, each way a task closes and the link check are executed by tests/course-week-task-routes.test.mjs through the real route and the week page.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, opens a week whose section holds a task, fills it in, reloads and reads it back.",
  },
  "/api/courses/runs/[runId]/tasks/[taskId]/finish": {
    reason:
      "Course hub: \"Finish the task\", stamping when a person's own task was finished; who may, what it asks for first and the course's closing rule are executed by tests/course-week-task-routes.test.mjs through the real route and the week page.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, fills in a task, presses Finish the task and reads its section done.",
  },
  "/api/courses/runs/[runId]/material-notes": {
    reason:
      "Learn hub: /api/courses/runs/[runId]/material-notes belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/runs/[runId]/normalise-weeks": {
    reason:
      "Learn hub: /api/courses/runs/[runId]/normalise-weeks belongs to the curriculum surface being rebuilt in October.",
    coverWhen:
      "When the October curriculum rebuild lands, because a spec written against today's shape would be thrown away with it.",
  },
  "/api/courses/runs/[runId]/packs-and-cases/[blockId]": {
    reason:
      "Course hub: a person's own pick in a Choose one and their Ready for my talk; who writes, who is refused, the pick's lock at the session and the ready box's wait for a case are executed by tests/course-hub-packs-and-cases.test.mjs; pressed in a browser on the preview kit.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, picks a pack on a week page, marks a talk ready, reloads and reads both back.",
  },
  "/api/courses/runs/[runId]/predictions": {
    reason:
      "Course hub: a person's own sealed predictions card, saved as they type, sealed in week 1 and opened in week 6; who writes, who is refused, the seal, the shut weeks and the opening are executed by tests/course-hub-sealed-predictions.test.mjs through the routes and the week page's shell; pressed in a browser on the preview kit.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, fills in and seals the card on week 1, moves the clock past the group's week 5 session and opens it on week 6.",
  },
  "/api/courses/runs/[runId]/predictions/people": {
    reason:
      "Course hub: an admin's list of whose predictions cards exist on a run, never an answer; every caller is executed by tests/course-hub-sealed-predictions.test.mjs.",
    coverWhen:
      "When a browser spec opens a run's page in the admin area with cards on it.",
  },
  "/api/courses/runs/[runId]/predictions/people/[uid]": {
    reason:
      "Course hub: an admin opens one person's predictions card, the opening recorded first; every caller, the order and a record that cannot be written are executed by tests/course-hub-sealed-predictions.test.mjs.",
    coverWhen:
      "When a browser spec opens a card from a run's page in the admin area and reads the record of the opening.",
  },
  "/api/courses/runs/[runId]/reflections": {
    reason:
      "Course hub: one person's reflections, read by the programme's lead and admins (a facilitator's own reflections too); every caller is executed by tests/course-hub-week-blocks-page.test.mjs. No page reads it yet: the facilitator's and the lead's pages that will are later pieces.",
    coverWhen:
      "When the page that shows a lead somebody's reflections exists and a browser spec opens it.",
  },
  "/api/courses/runs/[runId]/roles": {
    reason:
      "Courses: /api/courses/runs/[runId]/roles is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/sync-tasks": {
    reason:
      "Courses: /api/courses/runs/[runId]/sync-tasks is staff-facing, taken deliberately, and answered on the screen that called it.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/owner": {
    reason:
      "Course hub: a week's owner on the Weeks tab, the programme's lead's and admins'; every caller, every refusal and what it stores are executed by tests/course-hub-weeks-tab-week.test.mjs.",
    coverWhen:
      "When a browser spec signs in as a programme's lead on the Weeks tab.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/published": {
    reason:
      "The older week editor's way to take a published week back, refused once anybody has ticked or written in the week, or a live group's session for it has passed: every caller, every refusal, its words and that a refusal writes nothing are executed against the real route by tests/older-editor-locks.test.mjs, and the browser write it replaces is refused by scripts/rules-tests/tests/course-older-editor-locks.test.mjs. No spec opens the older week editor.",
    coverWhen: "When a browser spec opens the older week editor; it goes with that editor in the step that retires it.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/mode": {
    reason:
      "Course hub: In person or Online for a whole week on the Weeks tab, written as the groups' own week mode; every caller, the groups it leaves alone, the link it needs and that it emails nobody are executed by tests/course-hub-weeks-tab-week.test.mjs.",
    coverWhen:
      "When a browser spec signs in as a programme's lead on the Weeks tab, holds a week online and a member of a group opens its join link on the programme page.",
  },
  "/api/courses/runs/[runId]/weeks/[weekId]/save": {
    reason:
      "Course hub: the week editor's Save of a whole week, live at once, with the question it asks before taking out anything somebody has answered. The week editor's page sends it, and tests/e2e-emulators/editor.spec.mjs presses Save there, but that spec never writes the route's address down, so it is not counted as driving it. Every caller, every refusal, the ids it keeps and re-mints, the question and its second asking, that it deletes no row of anybody's work, and that History, compare, restore and the notice read its record as before are executed by tests/course-week-save.test.mjs and tests/course-week-save-intake.test.mjs against the real route.",
    coverWhen:
      "When the week editor's page sends it and a browser spec signs in as a programme's lead, changes a week, saves it, answers the question and reads the week back.",
  },
  "/api/courses/templates/[templateId]": {
    reason:
      "Courses: /api/courses/templates/[templateId] is staff-facing, taken deliberately, and answered on the screen that called it. Deleted from the Weeks tab's copy page by an admin: every other caller refused, and a run made from the template keeping its weeks, are executed by tests/course-hub-weeks-templates.test.mjs.",
    coverWhen:
      "When the run that opens on 21 September is administered through these routes with real applicants in it, because a mistake then costs a member their group rather than an admin a retry.",
  },
  "/api/events/[id]/archive": {
    reason:
      "Events authoring: /api/events/[id]/archive is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/broadcast": {
    reason:
      "Events authoring: /api/events/[id]/broadcast is a deliberate committee action whose result is visible on the manage screen. " +
      "Its preview, the count the change notice's Send button names, is executed as every kind of caller by tests/event-send-counts.test.mjs, " +
      "which holds that it writes nothing and takes no slot.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/calendar.ics": {
    reason:
      "Events authoring: /api/events/[id]/calendar.ics is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/cancel": {
    reason:
      "Events authoring: /api/events/[id]/cancel is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/collaborators": {
    reason:
      "Events authoring: /api/events/[id]/collaborators is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/delete": {
    reason:
      "Events authoring: /api/events/[id]/delete is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/rsvp/[rsvpId]/approve-change": {
    reason:
      "Events RSVP: /api/events/[id]/rsvp/[rsvpId]/approve-change is guest-facing, and is proven today by the hand pass over the frozen mobile baseline.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/api/events/[id]/rsvp/[rsvpId]/cancel": {
    reason:
      "Events RSVP: /api/events/[id]/rsvp/[rsvpId]/cancel is guest-facing, and is proven today by the hand pass over the frozen mobile baseline.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/api/events/[id]/rsvp/[rsvpId]/deny": {
    reason:
      "Events RSVP: /api/events/[id]/rsvp/[rsvpId]/deny is guest-facing, and is proven today by the hand pass over the frozen mobile baseline.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/api/events/[id]/rsvp/[rsvpId]/deny-change": {
    reason:
      "Events RSVP: /api/events/[id]/rsvp/[rsvpId]/deny-change is guest-facing, and is proven today by the hand pass over the frozen mobile baseline.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/api/events/[id]/rsvp/[rsvpId]/request-change": {
    reason:
      "Events RSVP: /api/events/[id]/rsvp/[rsvpId]/request-change is guest-facing, and is proven today by the hand pass over the frozen mobile baseline.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/api/events/[id]/test-rsvps": {
    reason:
      "Events authoring: /api/events/[id]/test-rsvps is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/events/[id]/update": {
    reason:
      "Events authoring: /api/events/[id]/update is a deliberate committee action whose result is visible on the manage screen.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/api/members/roster": {
    reason:
      "The members roster feeds a directory that is feature-flagged off, so nothing renders from it today.",
    coverWhen:
      "When the members directory is switched back on.",
  },
  "/api/newsletter/[id]/send": {
    reason:
      "Newsletter: /api/newsletter/[id]/send is pressed by a drafter or an approver who then reads the outcome on the screen.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/api/newsletter/[id]/send-test": {
    reason:
      "Newsletter: /api/newsletter/[id]/send-test is pressed by a drafter or an approver who then reads the outcome on the screen.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/api/newsletter/preview": {
    reason:
      "Newsletter: /api/newsletter/preview is pressed by a drafter or an approver who then reads the outcome on the screen.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/api/push/subscribe": {
    reason:
      "Web push: /api/push/subscribe needs a browser permission grant and the VAPID secrets.",
    coverWhen:
      "When a spec can accept the permission prompt against a target that has VAPID secrets.",
  },
  "/api/push/test": {
    reason:
      "Web push: /api/push/test needs a browser permission grant and the VAPID secrets.",
    coverWhen:
      "When a spec can accept the permission prompt against a target that has VAPID secrets.",
  },
  "/api/push/unsubscribe": {
    reason:
      "Web push: /api/push/unsubscribe needs a browser permission grant and the VAPID secrets.",
    coverWhen:
      "When a spec can accept the permission prompt against a target that has VAPID secrets.",
  },
  "/api/q/[slug]": {
    reason:
      "Short links: /api/q/[slug] answers naisi.uk/q/<slug> with a redirect and nothing else, so there is no screen for a browser spec to assert on. tests/tracked-links.test.mjs runs the route against a fake database and holds every printed code to the exact status and Location production sent before the route existed, with no record, with the database down and with the Admin SDK missing.",
    coverWhen:
      "When the short-link console gets its spec: create a link as an admin, follow naisi.uk/q/<slug> and land where it says, repoint it and land somewhere else. The fixture link is removed by the harness teardown on the Admin SDK, which the no-delete rule does not bind.",
  },
  "/api/q/[slug]/scan": {
    reason:
      "Printed QR codes: /api/q/[slug]/scan is a fire-and-forget counter the landing page posts to. It changes nothing a person can see, so there is no screen for a browser spec to assert on; tests/scan-counting.test.mjs and the persona battery hold its contract.",
    coverWhen:
      "With the short-link console's spec: once a link has been made there, the same run opens the page it points at with ?q=<slug> and asserts the count on /admin/links went up by one.",
  },
  "/api/register/resend": {
    reason:
      "The resend route re-sends the registration magic link and sits behind the same reCAPTCHA gate as /api/register.",
    coverWhen:
      "When registration next changes the cooldown or the copy on the check-your-inbox screen.",
  },
  "/api/scheduler/tick": {
    reason:
      "Scheduler: /api/scheduler/tick is executed against a fake database in tests/scheduler.test.mjs, which reaches branches a browser run cannot schedule.",
    coverWhen:
      "When a marker or cursor change has to be proven against real Firestore rather than the fake.",
  },
  "/api/search": {
    reason:
      "Search from the sidebar: its browser journey is the spec course-hub-search, unverified since its programmes step was added and not yet run in a browser; who may search and what every kind of reader finds, programmes included, is run against a real term by tests/search.test.mjs, and every persona's answer by the standing red team.",
    coverWhen: "When course-hub-search passes locally again, all seven steps, with a teardown manifest of zero and its status becomes verified, in the same diff as this entry goes.",
  },
  "/api/subscriptions": {
    reason:
      "Subscriptions: /api/subscriptions is covered by unit tests over the junction rows, and its answer is read on the page that posted it.",
    coverWhen:
      "When the first issue goes to the real list and an unsubscribe link is somebody's only way out.",
  },
  "/api/subscriptions/confirm": {
    reason:
      "Subscriptions: /api/subscriptions/confirm is covered by unit tests over the junction rows, and its answer is read on the page that posted it.",
    coverWhen:
      "When the first issue goes to the real list and an unsubscribe link is somebody's only way out.",
  },
  "/api/surveys/[surveyId]/open-at-event": {
    reason:
      "Surveys after events: opening one for its QR code; tests/surveys-events.test.mjs opens it once as an admin, refuses everybody else, view-as and a second press, and finds it emailed nobody.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups and check-ins, so a spec can make its survey, open it and answer it with the QR code.",
  },
  "/api/surveys/[surveyId]/people/[who]": {
    reason:
      "Surveys: opening one person's answers; tests/surveys-one-person.test.mjs opens them as every kind of caller, holds the opening recorded before anything of the person is read, and refuses whole when it cannot be recorded.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated, so a spec can make, send and answer a survey.",
  },
  // The questions somebody left blank (docs/surveys.md). A spec would need a
  // world holding an answer kept before questions were required, which no
  // fixture world holds and no page can make any more.
  "/api/surveys/[surveyId]/people/[who]/blanks": {
    reason:
      "Surveys: an admin's press that emails one person the questions they left blank; tests/surveys-blanks.test.mjs presses it as an admin, the programme's lead, a facilitator, members, signed out and during view-as, for a programme's survey and a guest of an event, and reads back the link, the press and the one notice.",
    coverWhen:
      "When the survey specs' fixture worlds seed an answer sent before questions were required, so a spec can press for its blanks, read the email in Mailpit, answer through the link and find the later answers marked.",
  },
  "/api/surveys/blanks": {
    reason:
      "Surveys: the answers to the questions left blank, sent through the link of blanks; tests/surveys-blanks.test.mjs sends them signed out, refuses an answer to anything not blank, a question left blank again, a spent or replaced link and a closed survey, and reads back the first answers unchanged.",
    coverWhen:
      "When the survey specs' fixture worlds seed an answer sent before questions were required, so a spec can press for its blanks, read the email in Mailpit, answer through the link and find the later answers marked.",
  },
  "/api/surveys/[surveyId]/blanks": {
    reason:
      "Surveys: the answers to the questions left blank, sent signed in; tests/surveys-blanks.test.mjs sends them as the person and is refused for somebody with nothing blank, somebody with no row, signed out and during view-as.",
    coverWhen:
      "When the survey specs' fixture worlds seed an answer sent before questions were required, so a spec can press for its blanks and answer them signed in at the survey's address inside the programme.",
  },
  "/api/surveys/[surveyId]/open": {
    reason:
      "Surveys: opening a leaving survey; tests/surveys-leaving.test.mjs opens one once as an admin, refuses everybody else and a second press, and finds it emailed nobody.",
    coverWhen:
      "When the leaving spec (tests/e2e/course-hub-leaving.spec.mjs) makes and opens its programme's leaving survey before somebody leaves, and reads its card on the left page.",
  },
  "/api/surveys/public-numbers": {
    reason:
      "Public numbers: Publish; tests/surveys-public-numbers.test.mjs drives it as an admin, the programme's lead, a reviewer, a facilitator, a member, signed out and in a view-as session, and reads back the record it keeps, which holds no person.",
    coverWhen:
      "When the end-to-end fixtures seed a programme whose survey at the end has answers, so a spec can publish its numbers and read them on the programme's public page.",
  },
  "/api/surveys/public-numbers/take-down": {
    reason:
      "Public numbers: Take it down; tests/surveys-public-numbers.test.mjs deletes a published record as an admin, refuses everybody else, and never takes down a record whose ids name another programme.",
    coverWhen:
      "When the end-to-end fixtures seed a programme whose survey at the end has answers, so a spec can publish its numbers and take them down again.",
  },
  "/api/surveys/[surveyId]/consent": {
    reason:
      "Surveys: a follow-ups consent changed signed in; tests/surveys-routes.test.mjs changes it as the person the survey was sent to and is refused for everybody else, signed out and during view-as.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated, so a spec can make, send and answer a survey.",
  },
  "/api/surveys/term/totals": {
    reason:
      "Surveys: This term in numbers as a file of totals; tests/surveys-term-numbers-file.test.mjs asks for it as every kind of caller, reads it line by line against the page's own view, and holds it to naming nobody and writing nothing.",
    coverWhen:
      "When an end-to-end spec downloads a file anywhere on the site, so the download path is driven in a browser once for all of them.",
  },
  "/(app)/learn/[runId]/group/[groupId]/people/[uid]": {
    reason:
      "Course hub: one person as their group's facilitator sees them. tests/course-person-page.test.mjs draws it as the group's facilitator, another group's, the lead, an admin and the person, and for somebody moved in from another group.",
    coverWhen: "When an end-to-end spec signs in as a group's facilitator after the group's first week, so the cut can be opened from the group's page.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/anonymous-feedback": {
    reason:
      "The anonymous form's answers for the programme's lead and admins; tests/anonymous-feedback.test.mjs renders it as the lead, an admin, the lead of another programme, a reviewer, a facilitator, a member and signed out, and finds only answers from a day that is over, each question's in alphabetical order.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated and anonymous answers from an earlier day, so a spec can read them as the lead.",
  },
  "/api/ai-survey/admin": {
    reason:
      "The admin page's totals; tests/ai-survey-flow.test.mjs holds that they are totals and that only the survey's own list reaches them.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/api/ai-survey/admin/clear": {
    reason:
      "Clearing pilot data: tests/ai-survey-flow.test.mjs holds that it works only in the pilot stage, only with the phrase typed, and takes every pilot pass with it.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/api/ai-survey/admin/close": {
    reason:
      "Closing the survey by hand: tests/ai-survey-flow.test.mjs holds nobody new at once and thirty minutes for somebody under way.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/api/ai-survey/admin/export": {
    reason:
      "The answers as a file: tests/ai-survey-flow.test.mjs holds one row a set, no ids and no times, and the download recorded first.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/api/ai-survey/admin/open": {
    reason:
      "Opening the survey: tests/ai-survey-flow.test.mjs holds that it refuses while anything it needs is missing and that it clears the pilot.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/api/ai-survey/code": {
    reason:
      "Sending a code to a University address for the anonymous survey: tests/public-write-gating.test.mjs holds its bot check and limits, and tests/ai-survey-no-trace.test.mjs that it reads no session and leaves no row in the send log.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/api/ai-survey/code/check": {
    reason:
      "Checking the code and using the address up, in one transaction; tests/ai-survey-no-trace.test.mjs holds that this step never touches an answer and that no time is stored against the used-email list.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/api/ai-survey/save": {
    reason:
      "Saving one page of answers against a signed pass; tests/ai-survey.test.mjs holds what a page may carry and that a pass cannot be forged, tests/ai-survey-no-trace.test.mjs what an answer set holds.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/api/ai-survey/session": {
    reason:
      "Coming back to an unfinished survey: which pages are saved and never an answer, held by tests/ai-survey-no-trace.test.mjs.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/api/anonymous-feedback": {
    reason:
      "Sending anonymous feedback; tests/society-feedback.test.mjs sends it as a member, committee and an admin, keeps exactly the seven fields and nothing of the sender, reads the session once, and refuses signed out, waiting, refused, view-as, a bad body, an unknown programme, a session past the last week and a flood past the limit.",
    coverWhen:
      "When a fixture can find the entry its member sent without anything naming the sender (a marker in the words, deleted by teardown from the waiting place), so a spec can sign a member in, open the form from the foot of Home, send it and read the thanks.",
  },
  "/api/admin/anonymous-feedback/[entryId]": {
    reason:
      "Dealt with, a note for admins, and deleting one kept entry; tests/society-feedback.test.mjs records which admin and when, leaves the entry's seven fields as they were, deletes the one entry and nothing else with a record that holds none of its content, and refuses everybody but an admin, a view-as session, a missing entry and an empty body.",
    coverWhen:
      "When a spec can run the night's move against the entry it sent (it reaches admins only from the next day), so it can open the admins' page, mark the entry dealt with, add a note and clear it out by hand.",
  },
  "/api/admin/anonymous-feedback/clear": {
    reason:
      "Counting and clearing out older anonymous feedback by hand; tests/society-feedback.test.mjs counts, refuses a day after today and a stale count, deletes only what is older and never reaches the waiting place, and refuses everybody but an admin.",
    coverWhen:
      "When a spec can run the night's move against the entry it sent (it reaches admins only from the next day), so it can open the admins' page, mark the entry dealt with, add a note and clear it out by hand.",
  },
  "/api/admin/anonymous-feedback/download": {
    reason:
      "The download of every kept entry; tests/society-feedback.test.mjs reads its header and row, its formula guard and that it names no admin, and refuses everybody but an admin.",
    coverWhen:
      "When a spec can run the night's move against the entry it sent (it reaches admins only from the next day), so it can open the admins' page, mark the entry dealt with, add a note and clear it out by hand.",
  },
  "/api/feedback": {
    reason:
      "The anonymous keep, change and drop form: answering by the programme's one link; tests/anonymous-feedback.test.mjs answers signed out, signed in and in a view-as session, keeps only the three answers, the programme and the day, and refuses a wrong, malformed, closed or destroyed form's link and a flood past either limit.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated, so a spec can send the survey at the end, answer it and open the form from its end.",
  },
  "/api/tasks/[id]/delete": {
    reason:
      "Task manager: /api/tasks/[id]/delete is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/delete-block": {
    reason:
      "Task manager: /api/tasks/[id]/delete-block is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/delete-subtask": {
    reason:
      "Task manager: /api/tasks/[id]/delete-subtask is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/notify": {
    reason:
      "Task manager: /api/tasks/[id]/notify is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/notify-member": {
    reason:
      "Task manager: /api/tasks/[id]/notify-member is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/send-for-review": {
    reason:
      "Task manager: /api/tasks/[id]/send-for-review is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/send-initial-notifications": {
    reason:
      "Task manager: /api/tasks/[id]/send-initial-notifications is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/tasks/[id]/send-review-outcome": {
    reason:
      "Task manager: /api/tasks/[id]/send-review-outcome is committee-only, pressed by hand every day, and its failure shows on the board that called it.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/api/unsubscribe": {
    reason:
      "Subscriptions: /api/unsubscribe is covered by unit tests over the junction rows, and its answer is read on the page that posted it.",
    coverWhen:
      "When the first issue goes to the real list and an unsubscribe link is somebody's only way out.",
  },
  "/api/webhooks/resend-events": {
    reason:
      "Webhooks: /api/webhooks/resend-events is driven by the provider rather than by a person, and its parsing is covered by the deliverability unit tests.",
    coverWhen:
      "When the provider changes its event shape and the parse has to be proven against a real delivery.",
  },
  "/(app)/admin/(admin-only)/collaborators": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/collaborators is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/deliverability": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/deliverability is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/email-designs": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/email-designs is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/email-designs/[templateId]": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/email-designs/[templateId] is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/email-designs/course/[templateId]": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/email-designs/course/[templateId] is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/flags": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/flags is read by one admin, a list of flags that links each person to their record; it changes nothing, and tests/member-conduct-flag.test.mjs runs the route that draws it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/members": {
    reason:
      "The Accounts list is read by one admin: a table of accounts, each row a link to that person's page. It changes nothing.",
    coverWhen:
      "When a permission grant is next handed to somebody other than the admin who makes it.",
  },
  "/(app)/admin/(admin-only)/newsletter": {
    reason:
      "Newsletter: /(app)/admin/(admin-only)/newsletter is used by two people deliberately, and the result is read back on the page they are looking at.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/(app)/admin/(admin-only)/projects": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/projects is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/registrations": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/registrations is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/links": {
    reason:
      "Admin CRUD and a dashboard: the short-link console is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it. What it can get wrong that matters is covered elsewhere: the destination validator and the route are unit-tested against every refused shape, the dashboard's arithmetic is unit-tested on rows shaped like the real ones, and both rules (admin-only with no delete, and counters nobody may write) are proved against every persona in the emulator.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/links/page-content": {
    reason:
      "Admin CRUD on one document: the /links page editor is used by one admin and fails loudly on the screen of the person who pressed Save. The thing it could get wrong that would matter is the PUBLIC page, and that cannot be broken by what is stored: tests/links-page-content.test.mjs runs the fetcher's projection over missing, damaged, empty and hostile documents and the built-in rows come back every time.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/sources": {
    reason:
      "Admin CRUD: the source-sheet library is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it. What it can get wrong that a browser spec would catch is covered elsewhere: the stored numbering is unit-tested and the admin-only rule is proved against every persona in the emulator.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/sources/[slug]": {
    reason:
      "Admin CRUD: the source-sheet editor is used by one admin and reports its own failures inline. The two things here that no deploy could fix afterwards, a reused source number and a published entry readable as a draft, are guarded by tests/source-numbering.test.mjs and scripts/rules-tests/tests/source-sheets.test.mjs rather than by a browser run.",
    coverWhen:
      "When a piece of printed material first carries a code pointing at one of these pages, because from then on a wrong page is a wrong sheet of paper in somebody's hand.",
  },
  "/(app)/admin/(admin-only)/site-status": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/site-status is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/subscriptions": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/subscriptions is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/(admin-only)/surveys/kairos": {
    reason:
      "Surveys: the Kairos page, each programme with the way to its report of totals; tests/kairos-file.test.mjs renders it before and after a run's last session, with no button and no sentence about a file.",
    coverWhen:
      "When the end-to-end fixtures seed a run whose last session is over, so a spec can open the report.",
  },
  "/(app)/admin/(admin-only)/surveys/kairos/[roundId]/[programmeId]": {
    reason:
      "Surveys: the Kairos report, fourteen measures in totals; tests/kairos-report.test.mjs counts each on a made-up programme and renders the page over a programme's three surveys, its register and its ratings.",
    coverWhen:
      "When the end-to-end fixtures seed a run whose last session is over, so a spec can open the report.",
  },
  "/(app)/admin/(admin-only)/surveys/public-numbers": {
    reason:
      "Public numbers: the admins' page; tests/surveys-public-numbers.test.mjs renders it before and after publishing, with the offer, the ticked quotes, the boxes of what is published ticked and both previews, and finds no name.",
    coverWhen:
      "When the end-to-end fixtures seed a programme whose survey at the end has answers, so a spec can publish its numbers and read them on the programme's public page.",
  },
  "/(app)/admin/(admin-only)/surveys/term": {
    reason:
      "Surveys: This term in numbers; tests/surveys-term-numbers-page.test.mjs renders the real page as every kind of caller over a term with events, check-ins, an event's survey and two programmes, and tests/surveys-term-numbers.test.mjs holds each number to its own page's reader.",
    coverWhen:
      "When the end-to-end fixtures seed a term whose events have check-ins and whose programmes have sent their surveys, so a spec can open the page as an admin.",
  },
  "/(app)/admin/(admin-only)/surveys/[surveyId]/answered/[who]": {
    reason:
      "Surveys: one person's answers, opened from the Answers tab; tests/surveys-one-person.test.mjs renders the page before the opening and what it draws once the opening route answers.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated, so a spec can make, send and answer a survey.",
  },
  "/(app)/admin/(admin-only)/task-templates": {
    reason:
      "Admin CRUD: /(app)/admin/(admin-only)/task-templates is used by one admin, fails loudly on the screen of the person who pressed the button, and nothing member-facing waits on it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/admissions/forms": {
    reason:
      "Application forms: /(app)/admin/admissions/forms is a committee screen an admin uses a few times a term, and a fault in it is seen by the person using it.",
    coverWhen:
      "When the first application form is opened to applicants, alongside the spec that walks an applicant through it.",
  },
  "/(app)/admin/admissions/forms/[roundId]": {
    reason:
      "Application forms: /(app)/admin/admissions/forms/[roundId] is a committee screen, and a fault in it is seen by the lead or admin using it.",
    coverWhen:
      "When the first application form is opened to applicants, alongside the spec that walks an applicant through it.",
  },
  "/(app)/admin/admissions/forms/[roundId]/form": {
    reason:
      "Application forms: /(app)/admin/admissions/forms/[roundId]/form is the editor an admin builds the term's questions in, and a fault in it is seen by the admin using it.",
    coverWhen:
      "When the first application form is opened to applicants, alongside the spec that walks an applicant through it.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]": {
    reason:
      "A programme's own address, with no tab: it draws nothing of its own and forwards an admin or the lead to the Overview and a reviewer to the applications, or draws the tabs' 'there is no programme here'. tests/programmes-page.test.mjs renders it as every kind of caller, and the persona battery asks it in both passes.",
    coverWhen:
      "When a browser spec follows a link to a programme itself (the menu's programme entries, or Home's), since that link is the journey this address serves.",
  },
  "/(app)/admin/admissions/programmes": {
    reason:
      "The Programmes page: a committee screen whose every card, count and line comes from src/lib/applications/programmes/list.ts, which tests/programmes-page.test.mjs runs and renders as every kind of caller against a whole term; a fault in it is seen by the lead or admin using it.",
    coverWhen:
      "When a browser spec walks a lead from the menu into their programme, which is the journey this page starts.",
  },
  "/(app)/admin/admissions/forms/[roundId]/pool": {
    reason:
      "Application system: /(app)/admin/admissions/forms/[roundId]/pool is an admin's page whose every number is worked out by modules the unit suite executes; nobody has applied through the new form yet, so there is no term to drive it against.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/(app)/admin/admissions/forms/[roundId]/rooms": {
    reason:
      "The week's rooms: the journey is written as the spec course-hub-week-rooms (a room set in its row, one pasted, the term's rooms), which has not had its first green run yet; the page is rendered as every caller, and its every press made against the real routes, by tests/course-week-rooms.test.mjs.",
    coverWhen: "When course-hub-week-rooms first passes locally with a teardown manifest of zero and its status becomes verified, in the same diff as this entry goes.",
  },
  "/(app)/admin/admissions/forms/[roundId]/rooms/term": {
    reason:
      "The term's rooms: the last step of the spec course-hub-week-rooms, which has not had its first green run yet; the grid is rendered as every caller by tests/course-week-rooms.test.mjs, and its panel that emails a group its rooms by tests/course-term-rooms-email.test.mjs.",
    coverWhen: "When course-hub-week-rooms first passes locally with a teardown manifest of zero and its status becomes verified, in the same diff as this entry goes.",
  },
  "/(app)/admin/admissions/forms/[roundId]/send": {
    reason:
      "Application system: /(app)/admin/admissions/forms/[roundId]/send is an admin's page whose every number is worked out by modules the unit suite executes; nobody has applied through the new form yet, so there is no term to drive it against.",
    coverWhen:
      "When the first application form has closed on dev and a whole decision day is rehearsed there, because that rehearsal is the journey a spec would drive.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/applications/freed-places": {
    reason:
      "Application forms: the freed-places page is reached from a programme's Applications tab, is rendered to HTML as each caller by tests/applications-freed-places-page.test.mjs, and was checked by hand at 1440 and 390 against a seeded emulator.",
    coverWhen:
      "When the end-to-end fixtures can seed a form after decision day with a place given back and a pooled applicant told no offer.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/form": {
    reason:
      "An intake's Application form tab: a thin page over loadFormScreen, whose answer to an admin, the intake's lead, its reviewer, the lead of another intake, committee, a member and somebody signed out is executed by tests/intake-form-builder.test.mjs, beside the routes the screen saves through.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake and its lead, ahead of the first term whose questions are written on these screens.",
  },
  // ADDED (December 2026): an intake's Offers, a view of its one Applications tab.
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/offers": {
    reason:
      "An intake's Offers: a page that writes nothing over loadOffersView, whose answer to an admin, the intake's lead, its reviewer, the lead of another intake, a facilitator of the run, a member, a view-as session, a combined form and a course joined by invitation, and whose words drawn, are executed by tests/intake-offers-view.test.mjs from a world seeded through the real writers.",
    coverWhen:
      "When the emulator journeys of a lead's decisions send a place, so a spec can open the view after Ready to send and see the rows that send made.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review": {
    reason:
      "An intake's list of applications, as a reviewer's queue or the deciders' list: executed as a reviewer in the batch, outside it, of another intake, the lead, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, an admin and a view-as session by tests/intake-review.test.mjs, with unique values planted and every payload searched.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its reviewers and sent applications, ahead of the first term whose applications are read on these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]": {
    reason:
      "One application of an intake, for the role that asks: executed as a reviewer in the batch, outside it, of another intake, the lead, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, an admin and a view-as session by tests/intake-review.test.mjs, with unique values planted and every payload searched.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its reviewers and sent applications, ahead of the first term whose applications are read on these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/mine": {
    reason:
      "A reviewer's own review of one application: executed as a reviewer in the batch, outside it, of another intake, the lead, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, an admin and a view-as session by tests/intake-review.test.mjs, with unique values planted and every payload searched.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its reviewers and sent applications, ahead of the first term whose applications are read on these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]": {
    reason:
      "One application's decision: chosen, held, cleared or marked as met: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/preview": {
    reason:
      "The email one waiting decision would send, with no address in it: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready": {
    reason:
      "Ready to send, On hold and Interviews: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send": {
    reason:
      "One decision's send, with its second-place and test-first refusals: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send-all": {
    reason:
      "Every tested waiting decision's send, counts only: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/reverse": {
    reason:
      "A reversal of a sent decision, which is an admin's alone: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/invite": {
    reason:
      "An invitation to an invitation-only intake: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/interview": {
    reason:
      "An invitation to interview with a day, a time and a place or a link, decided and sent in one press: executed as the lead, an admin, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-waiting-list-and-interview.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]/assess": {
    reason:
      "An admin's press for Pangram's check or Claude's read of one application: executed as an admin, the lead, a reviewer, the lead of another intake, SU-recognised committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-assess.test.mjs, with both services faked and the payloads searched for names.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake and a sent application, and a stub for both services, ahead of the first term whose applications are read on these screens.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/resend": {
    reason:
      "Sending a sent decision's email again: executed as the lead, an admin, a reviewer, the lead of another intake, committee named on nothing, a member, the applicant, signed out and a view-as session by tests/intake-decide-routes.test.mjs and tests/intake-decide.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term with an intake, its lead and sent applications, ahead of the first term whose decisions are sent from these screens.",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind": {
    reason:
      "Reminding one person of the offer they have not answered: executed as the lead and an admin, and refused as a reviewer, a facilitator of the run, the lead of another intake, committee named on nothing, a member, the applicant, signed out and a view-as session, with two presses at once and the cap of three, by tests/intake-offer-chase.test.mjs; and of their group answer (`about: \"group\"`) by tests/intake-group-chase.test.mjs and tests/intake-group-email.test.mjs the same ways, with every email door recorded and none sent.",
    coverWhen:
      "When the emulator journeys of a lead's decisions send a place and a seeded day passes for it, so a spec can press it from the Offers view's Needs you.",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/more-time": {
    reason:
      "Giving one person more time to answer their offer: executed as the lead and an admin, and refused as a reviewer, a facilitator of the run, the lead of another intake, committee named on nothing, a member, the applicant, signed out and a view-as session, with the day moved on the person's own page, by tests/intake-offer-chase.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the emulator journeys of a lead's decisions send a place and a seeded day passes for it, so a spec can press it from the Offers view's Needs you.",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/withdraw": {
    reason:
      "Withdrawing an offer nobody answered: executed as the lead and an admin, and refused as a reviewer, a facilitator of the run, the lead of another intake, committee named on nothing, a member, the applicant, signed out and a view-as session, with the run's row closed and never deleted, by tests/intake-offer-chase.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the emulator journeys of a lead's decisions send a place and a seeded day passes for it, so a spec can press it from the Offers view's Needs you.",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind-everyone": {
    reason:
      "Reminding everybody whose offer waits for an answer: executed as the lead and an admin, and refused as a reviewer, a facilitator of the run, the lead of another intake, committee named on nothing, a member, the applicant, signed out and a view-as session, with the email log seeded and the count that changed refused, by tests/intake-offer-chase.test.mjs; with group answers beside place answers by tests/intake-group-chase.test.mjs, with every email door recorded and none sent.",
    coverWhen:
      "When the emulator journeys of a lead's decisions send a place and a seeded day passes for it, so a spec can press it from the Offers view's Needs you.",
  },
  "/api/admissions/forms/[roundId]/course-sets": {
    reason:
      "A per-course term's sections: made by an admin (shared) or an intake's lead (their own), executed by tests/intake-form-builder.test.mjs as every kind of caller, the locks included.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term and its intake's lead, ahead of the first term whose questions are written on these screens.",
  },
  "/api/admissions/forms/[roundId]/course-sets/[setId]": {
    reason:
      "A per-course term's section: changed, moved and deleted by an admin or its intake's lead, executed by tests/intake-form-builder.test.mjs as every kind of caller, both locks and a term being deleted or archived included.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term and its intake's lead, ahead of the first term whose questions are written on these screens.",
  },
  "/api/admissions/forms/[roundId]/question-preview": {
    reason:
      "A question's text as the segments an applicant sees, made on the server for a decider; tests/intake-form-builder.test.mjs executes it as every kind of caller and holds that maths comes back as server-made segments.",
    coverWhen:
      "When the end-to-end fixtures can seed a per-course term and its intake's lead, ahead of the first term whose questions are written on these screens.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ratings": {
    reason:
      "Course hub: a programme's ratings for its lead and admins; tests/course-ratings.test.mjs renders it as the lead, an admin, a reviewer and another programme's lead, before and after the run's last session.",
    coverWhen:
      "When the end-to-end fixtures seed a run whose last session is over, with the programme's lead signed in.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/circles": {
    reason:
      "Circles' old address, which forwards an admin and the programme's lead to People in groups shown as Rings: the forward, and what a reviewer and somebody with no role are drawn, are executed by tests/course-hub-board-rings.test.mjs; every reader's answer by the persona battery.",
    coverWhen: "When the Rings spec (scripts/e2e-fixtures/course-hub-board-rings.mjs), which opens this address and lands on Rings, has run green under the harness and is marked verified.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/publish": {
    reason:
      "Course hub: Publish's own page under a programme's Groups tab, reached from the Overview and from People in groups: its readiness check, the two emails and Publish's own buttons, for a programme's lead and admins. Its every caller, what it blocks and what it only warns, each against a real press, are executed by tests/course-hub-get-ready.test.mjs, the way there by tests/course-hub-people-in-groups.test.mjs, and it was checked by hand at 1440 and 390.",
    coverWhen:
      "When the groups-go-out spec presses Publish from a programme's Groups tab rather than from the run editor's board.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/set-up": {
    reason:
      "Course hub: the guided page that starts an intake of a per-course term (its steps, each Done, To do or Optional from what is stored, the step open beside them, and Open applications at its foot), for its lead and admins. Who it opens for, every step's state and what opening waits for are executed by tests/intake-new-intake.test.mjs against the in-memory store, with the real page, loader and routes.",
    coverWhen:
      "When the emulator seed holds a per-course term with a course added to it and nothing open, and a spec sets the intake up as an admin and opens its applications.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/settings": {
    reason:
      "Course hub: an intake's Settings (its dates and weeks, places and groups, how people join, who leads and reviews, and what only an admin may change) for an intake of a per-course term, its lead and admins. Who it opens for, what a lead may and may not change on the server, and what the page draws are executed by tests/intake-set-up.test.mjs and tests/intake-settings.test.mjs against the in-memory store, with the real page, loader and route.",
    coverWhen:
      "When the emulator seed holds an intake of a per-course term with a lead, and a spec opens its Settings as the lead and as an admin.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/copy": {
    reason:
      "Course hub: Copy weeks from the course, a page of the Weeks tab; its every caller and the copy it sends (never an overwrite) are executed by tests/course-hub-weeks-tab.test.mjs, and its saved templates (listed, copied into empty weeks only, saved and deleted by admins) by tests/course-hub-weeks-templates.test.mjs.",
    coverWhen:
      "When a course has two runs on dev and a browser spec copies one's weeks into the other as its programme's lead.",
  },
  "/(app)/admin/courses": {
    reason:
      "Course authoring: the Courses list is for admins and course drafters and approvers, and a mistake there is visible to its author before a member reaches it; its words are executed, and its New course and its run column are held against its source, by tests/course-pages-redrawn.test.mjs.",
    coverWhen:
      "When a second person authors a course, because the cover today is the author reading back their own screen.",
  },
  "/(app)/admin/courses/[courseId]/facilitator-guide": {
    reason:
      "Course authoring: /(app)/admin/courses/[courseId]/facilitator-guide is admin-only, and what it loads is read back on the guide's own pages by the admin who loaded it; its every caller is executed by tests/course-facilitator-guide.test.mjs.",
    coverWhen:
      "When a second person loads a course's facilitator guide, because the cover today is the admin reading back their own screen.",
  },
  "/(app)/admin/courses/[courseId]/page": {
    reason:
      "Course authoring: /(app)/admin/courses/[courseId]/page is admin-only, and a mistake there is visible to its author before a member reaches it.",
    coverWhen:
      "When a second person authors a course, because the cover today is the author reading back their own screen.",
  },
  "/(app)/admin/courses/[courseId]/runs/[runId]/applications": {
    reason:
      "Course authoring: /(app)/admin/courses/[courseId]/runs/[runId]/applications is admin-only, and a mistake there is visible to its author before a member reaches it.",
    coverWhen:
      "When a second person authors a course, because the cover today is the author reading back their own screen.",
  },
  "/(app)/admin/courses/[courseId]/runs/[runId]/retrospective": {
    reason:
      "Course authoring: /(app)/admin/courses/[courseId]/runs/[runId]/retrospective is admin-only, and a mistake there is visible to its author before a member reaches it.",
    coverWhen:
      "When a second person authors a course, because the cover today is the author reading back their own screen.",
  },
  "/(app)/admin/courses/[courseId]/runs/[runId]/weeks/[weekId]": {
    reason:
      "Course authoring: /(app)/admin/courses/[courseId]/runs/[runId]/weeks/[weekId] is admin-only, and a mistake there is visible to its author before a member reaches it.",
    coverWhen:
      "When a second person authors a course, because the cover today is the author reading back their own screen.",
  },
  "/(app)/committee/tasks": {
    reason:
      "Task manager: the committee's daily surface, unchanged for months, and a break is reported by a person within the hour.",
    coverWhen:
      "When the task manager is next changed, or when the risk-ordered list reaches it: today it is covered only by the committee noticing within the hour.",
  },
  "/(app)/credentials": {
    reason:
      "The credentials page is a placeholder: the feature has rules deployed but no code behind it. The protected-route-gate battery asserts only that a signed-out visitor is redirected off it.",
    coverWhen:
      "When the credentials store is built and holds a real secret.",
  },
  "/(app)/events/manage/[id]/preview": {
    reason:
      "Events authoring: /(app)/events/manage/[id]/preview is committee-facing, and a failure surfaces on the editor that caused it.",
    coverWhen:
      "When the events authoring spec (scripts/e2e-fixtures/events-authoring.mjs, written when the editor was reshaped on 1 November 2026) is extended to it, in the pull request that next changes it.",
  },
  "/(app)/learn/facilitate/[askId]": {
    reason:
      "Course hub: the page an ask to facilitate opens, rendered to HTML for the person asked, somebody else and every state of an ask by tests/course-hub-facilitator-asks.test.mjs, and checked by hand at 390 and 1440.",
    coverWhen: "With the spec for the ask above.",
  },
  "/(app)/learn/facilitator-guide": {
    reason:
      "Facilitator guide: /(app)/learn/facilitator-guide, the short list of guides for somebody facilitating on two courses or more, is drawn on the server from the caller's own groups; every kind of caller (one course, two, nobody, an admin who facilitates nothing, a course being destroyed, signed out) is rendered to HTML by tests/messages.test.mjs.",
    coverWhen:
      "When the end-to-end fixtures seed a facilitator with groups on two courses, with the menu's Facilitating part.",
  },
  "/(app)/learn/facilitator-guide/[courseId]": {
    reason:
      "Facilitator guide: /(app)/learn/facilitator-guide/[courseId] is drawn on the server behind the guide's own gate; its every caller is executed by tests/course-facilitator-guide.test.mjs, and it was checked by hand at 1440 and 390 with a whole guide loaded.",
    coverWhen:
      "When the end-to-end fixtures seed a course's facilitator guide and sign in as a group's facilitator.",
  },
  "/(app)/learn/facilitator-guide/[courseId]/[doc]": {
    reason:
      "Facilitator guide: /(app)/learn/facilitator-guide/[courseId]/[doc] is drawn on the server behind the guide's own gate; its every caller is executed by tests/course-facilitator-guide.test.mjs, and it was checked by hand at 1440 and 390 with a whole guide loaded.",
    coverWhen:
      "When the end-to-end fixtures seed a course's facilitator guide and sign in as a group's facilitator.",
  },
  "/(app)/learn/[runId]/admissions": {
    reason:
      "Learn hub: /(app)/learn/[runId]/admissions is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/email": {
    reason:
      "Learn hub: /(app)/learn/[runId]/email is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/group/[groupId]/edit": {
    reason:
      "Learn hub: /(app)/learn/[runId]/group/[groupId]/edit is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/group/[groupId]/edit/[weekId]": {
    reason:
      "Learn hub: /(app)/learn/[runId]/group/[groupId]/edit/[weekId] is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/group/[groupId]/email": {
    reason:
      "Learn hub: /(app)/learn/[runId]/group/[groupId]/email is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/group/[groupId]/ratings": {
    reason:
      "Course hub: a group's ratings for its facilitators once the run is over; tests/course-ratings.test.mjs renders it as a facilitator, a co-facilitator, an admin, a fellow and somebody signed out.",
    coverWhen:
      "When the end-to-end fixtures seed a run whose last session is over, with a group's facilitator signed in.",
  },
  "/(app)/learn/[runId]/group/[groupId]/review": {
    reason:
      "Learn hub: /(app)/learn/[runId]/group/[groupId]/review is part of the curriculum surface being rebuilt in October, so a spec written now would be rewritten with it.",
    coverWhen:
      "When the October curriculum rebuild lands and its first cohort works a week through the new shape.",
  },
  "/(app)/learn/[runId]/group/[groupId]/update": {
    reason:
      "Course hub: the update composer for one group, opened from its page by its facilitators; the page's every caller is executed by tests/course-hub-updates-pages.test.mjs and its route by tests/course-hub-updates-routes.test.mjs.",
    coverWhen:
      "When the end-to-end fixtures can seed a run Publish has told, with a group's facilitator signed in.",
  },
  "/api/courses/groups/[groupId]/pairs": {
    reason:
      "Course hub: pairs and laptops typed for a session in pairs (Technical AI Safety's hands-on night): who may type them, who can be in a pair, the sizes a save refuses, the laptop check that never refuses and what a save writes are executed by tests/course-hub-pairs.test.mjs as every kind of caller; typed in a browser on the preview kit at 390 and 1440.",
    coverWhen:
      "When a browser spec signs in a group's facilitator before a session in pairs, pairs the group on the pairs page and a member of the group reads their partner on their week page.",
  },
  "/api/courses/groups/[groupId]/notes": {
    reason:
      "Course hub: the notes a group's facilitators share; who writes, who is refused, what a note keeps and what takes it away are executed by tests/course-hub-group-notes.test.mjs, and the page that reads them by tests/course-hub-facilitator-pages.test.mjs; written in a browser on the preview kit at 1440.",
    coverWhen:
      "When the facilitator's week spec writes a note on the group page and reads it back.",
  },
  "/api/courses/groups/[groupId]/ratings": {
    reason:
      "Course hub: one rating of one fellow at a programme's end; who rates whom, every refusal and what a rating keeps are executed by tests/course-ratings.test.mjs as each kind of caller.",
    coverWhen:
      "When the end-to-end fixtures seed a run whose last session is over, with a group's facilitator signed in.",
  },
  "/api/courses/groups/[groupId]/shared-notes": {
    reason:
      "Course hub: the notes a group shares on its week pages; who adds one, who is refused, what a note keeps and what takes it away are executed by tests/course-hub-shared-notes.test.mjs, with the week page and the Attendance tab that draw them; added in a browser on the preview kit at 390 and 1440.",
    coverWhen:
      "When a browser spec signs in a member of a group Publish has told, opens a week's page, adds a note and reads it back.",
  },
  "/api/courses/groups/[groupId]/shared-notes/[noteId]": {
    reason:
      "Course hub: a note shared with a group, deleted by the person who wrote it; its writer and every other caller are executed by tests/course-hub-shared-notes.test.mjs; deleted in a browser on the preview kit.",
    coverWhen:
      "When the same browser spec deletes the note it added.",
  },
  "/api/courses/runs/[runId]/team/check-in": {
    reason:
      "Course hub: this week's check-in on an incubator team's page; who saves it, who is refused, the week rule and what deletion does are executed by tests/course-hub-team-page-routes.test.mjs and tests/course-hub-team-page-deletion.test.mjs, and the page that draws it by tests/course-hub-team-page-pages.test.mjs; saved in a browser on the preview kit at 390 and 1440.",
    coverWhen:
      "When the incubator's browser spec, after telling everyone their team, signs in a person in a team, opens their team's page from the programme's page and saves a check-in.",
  },
  "/api/courses/runs/[runId]/team/links": {
    reason:
      "Course hub: a link added to an incubator team's page (its Team links); the limit, the https rule and every caller are executed by tests/course-hub-team-page-routes.test.mjs; added in a browser on the preview kit.",
    coverWhen: "When the same browser spec adds a link and reads it back on the team's page.",
  },
  "/api/courses/runs/[runId]/team/links/[linkId]": {
    reason:
      "Course hub: a link removed from an incubator team's page, by anybody in the team; another team's person and every other caller are executed by tests/course-hub-team-page-routes.test.mjs; removed in a browser on the preview kit.",
    coverWhen: "When the same browser spec removes the link it added.",
  },
  "/api/courses/runs/[runId]/team/hand-in": {
    reason:
      "Course hub: an incubator team's one hand-in; the tick, the 200 words, the due day's 23:59 and every caller are executed by tests/course-hub-team-page-routes.test.mjs; handed in on the preview kit before and after the deadline.",
    coverWhen:
      "When the incubator's browser spec can seed a run whose hand-in is due, and a person in a team hands in for it.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/pitching-week": {
    reason:
      "Course hub: pitching week's settings, saved from the card on a programme's Groups, Pitches by its lead or an admin; every caller, every field's check, the stored fields, a save with teams made and each kind of programme are executed by tests/course-hub-pitching-week-settings.test.mjs.",
    coverWhen:
      "When the incubator's browser spec sets pitching week's settings on Pitches before anybody pitches, in place of the seed that writes them today.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/hand-in": {
    reason:
      "Course hub: an incubator's hand-in dates, set by its lead or an admin on the Teams tab; every caller and every refusal are executed by tests/course-hub-team-page-routes.test.mjs.",
    coverWhen: "When the incubator's browser spec sets the hand-in dates on the Teams tab before a team hands in.",
  },
  "/(app)/learn/[runId]/team": {
    reason:
      "Course hub: an incubator team's own page, drawn by tests/course-hub-team-page-pages.test.mjs as every kind of caller in week 5, in the break, in February and after the end; photographed on the preview kit at 390 and 1440.",
    coverWhen:
      "When the incubator's browser spec, after telling everyone their team, opens a person's team page from the programme's page.",
  },
  "/(app)/learn/[runId]/team/hand-in": {
    reason:
      "Course hub: an incubator team's hand-in page, drawn by tests/course-hub-team-page-pages.test.mjs before and after its deadline and for every kind of caller; photographed on the preview kit.",
    coverWhen: "With the spec for the hand-in route above.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/teams/[teamId]": {
    reason:
      "Course hub: one team's page as an incubator's lead and admins read it, from the Teams tab's Hand-ins; drawn by tests/course-hub-team-page-pages.test.mjs for the lead, an admin, the reviewer and everybody else.",
    coverWhen: "When the incubator's browser spec opens a team's page from the Teams tab as the lead.",
  },
  "/(app)/learn/pairs/[groupId]": {
    reason:
      "Course hub: the pairs page for a session in pairs, drawn as each kind of caller and with its pairs, checks and rows held word for word by tests/course-hub-pairs.test.mjs, and its one calm page for everybody else held byte for byte, for a real, an archived and a made-up group, by tests/course-hub-not-for-you.test.mjs; photographed on the preview kit at 390 and 1440.",
    coverWhen:
      "When the browser spec that pairs a group drives the page.",
  },
  "/(app)/newsletter": {
    reason:
      "Newsletter: /(app)/newsletter is used by two people deliberately, and the result is read back on the page they are looking at. The protected-route-gate battery asserts only that a signed-out visitor is redirected off it.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/(app)/newsletter/[id]": {
    reason:
      "Newsletter: /(app)/newsletter/[id] is used by two people deliberately, and the result is read back on the page they are looking at.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/(app)/newsletter/new": {
    reason:
      "Newsletter: /(app)/newsletter/new is used by two people deliberately, and the result is read back on the page they are looking at.",
    coverWhen:
      "When the first issue goes to the real list, because a mis-send cannot be recalled.",
  },
  "/(auth)/pending-approval": {
    reason:
      "Pending approval is one sentence and a sign-out link, rendered for every account this harness creates.",
    coverWhen:
      "When registration next changes what a fresh account lands on.",
  },
  "/(public)": {
    reason:
      "The landing page is server-rendered from static content or one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/about": {
    reason:
      "The About page is static: server-rendered from words in its own file, with no read and no form, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the page gains anything read from the database or anything a visitor can submit, because from then on a break is no longer visible at a glance.",
  },
  "/api/availability": {
    reason:
      "The caller's own usual week and weeks, read. Executed by tests/availability-usual-week.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member): the week saved, its differences, the mark and its clearing, the caller's own record only, no browser spec yet.",
    coverWhen:
      "When a browser spec signs in, paints a usual week and one changed week on the When you're free page, marks it right and reloads to find it.",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/reply": {
    reason:
      "A person's answer to what they were sent about one course of a per-course term (I'm coming, I can't make it, accept the invitation, no thanks). Executed by tests/intake-outcome-reply.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member, another member trying the first one's application), against the real handler; no browser spec yet.",
    coverWhen:
      "When a browser spec signs in as a member with a sent application and a place, presses I'm coming and then I can't make it with a reason, and finds the card say so.",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group": {
    reason:
      "A person accepts the group Send groups asked them to accept (Accept this group). Executed by tests/intake-group-answer.test.mjs as every kind of caller (the person, another member, signed out, a view-as session, the intake's lead, an admin), against the real handler; no browser spec draws a group on a person's own page yet.",
    coverWhen:
      "When an emulator spec has the lead send groups to somebody who accepted an offer with no group, signs in as them, opens their application page and accepts the group.",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/ask": {
    reason:
      "A person asked to accept their group asks for a different one, ticking the groups they could make. Executed by tests/intake-group-ask.test.mjs as every kind of caller (the person, a place by hand, an invitation, somebody not told, somebody who accepted, signed out, a view-as session), against the real handler; no browser spec draws a group on a person's own page yet.",
    coverWhen:
      "When an emulator spec has the lead send groups to somebody who accepted an offer with no group, signs in as them, opens their application page and asks for a different group.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/different-group": {
    reason:
      "The intake's lead or an admin decides an ask for a different group (a move with one email, Write back with one email) and tests the two emails. Executed by tests/intake-group-ask.test.mjs and tests/intake-group-email.test.mjs as every kind of caller (the lead, an admin, another committee member, a member, the person, signed out, a view-as session), against the real handler.",
    coverWhen: "When an emulator spec asks for a different group as a person and then decides it as the intake's lead from the Offers view.",
  },
  "/(public)/applications/[roundId]/[intakeId]/different-group": {
    reason:
      "The page a person asked to accept their group uses to ask for a different one. Its reader (loadGroupAskPage) is executed by tests/intake-group-ask.test.mjs for the person asked, after asking, and for people nothing asks it of; no browser spec opens it yet.",
    coverWhen: "When an emulator spec signs in as somebody asked to accept their group and opens \"I’d like a different group\" from their application page.",
  },
  "/api/admissions/applications/me/university-email": {
    reason:
      "A waiting account adds or corrects its university address from Confirm it now. Executed by tests/intake-waiting-address.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a waiting account with and without an address, one whose address is confirmed, a member), against the real handler; the emulator browser spec drives it as a person.",
    coverWhen:
      "When an emulator spec asks for the address itself (requestAs) beside the form that calls it, so that its covers entry can be checked against an address the spec writes down.",
  },
  "/api/availability/usual": {
    reason:
      "Writing the caller's own usual week. Executed by tests/availability-usual-week.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member): the week saved, its differences, the mark and its clearing, the caller's own record only, no browser spec yet.",
    coverWhen:
      "When a browser spec signs in, paints a usual week and one changed week on the When you're free page, marks it right and reloads to find it.",
  },
  "/api/availability/week": {
    reason:
      "Writing one week of the caller's own record as differences from the usual week. Executed by tests/availability-usual-week.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member): the week saved, its differences, the mark and its clearing, the caller's own record only, no browser spec yet.",
    coverWhen:
      "When a browser spec signs in, paints a usual week and one changed week on the When you're free page, marks it right and reloads to find it.",
  },
  "/api/availability/usual/right": {
    reason:
      "Saying the caller's own usual week is right, with their campuses, from the confirm step a place leads to. Executed by tests/availability-usual-right.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member, another person's record): the mark, its lapsing, the changed week and the ticks in one write, the 409 with the fresh week, no browser spec yet.",
    coverWhen:
      "When a browser spec signs in as somebody who accepted a place, opens Check when you're free, ticks their campuses, changes their week and presses Yes, this is right.",
  },
  "/api/availability/week/right": {
    reason:
      "Marking a week right on the caller's own record. Executed by tests/availability-usual-week.test.mjs as every kind of caller (signed out, a rejected account, a view-as session, a pending account, a member): the week saved, its differences, the mark and its clearing, the caller's own record only, no browser spec yet.",
    coverWhen:
      "When a browser spec signs in, paints a usual week and one changed week on the When you're free page, marks it right and reloads to find it.",
  },
  "/(public)/profile/availability": {
    reason:
      "When you're free: the signed-in person's own usual week and week-by-week changes, in the public group so that an account still waiting for approval can reach it. The routes behind it are executed by tests/availability-usual-week.test.mjs, but no browser spec drives the page yet.",
    coverWhen:
      "When a browser spec signs in, paints a usual week and one changed week on the When you're free page, marks it right and reloads to find it.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback": {
    reason:
      "An intake's Feedback tab, From participants: the line of weeks and a week's check-in as totals and comments, once the week is fixed, with the lead's floors. Rendered by tests/feedback-tab.test.mjs for the intake's lead, an admin, its reviewer, a facilitator, a member and the lead of another course, from a seeded intake with fixed weeks; no browser spec drives it yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with a week of check-ins answered and fixed, so a browser spec can open the tab as its lead and an admin.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/facilitators": {
    reason:
      "An intake's Feedback tab, From facilitators: a week's session reports as cards, wants a hand and new first, then the groups with none in. Rendered by tests/feedback-tab.test.mjs for the intake's lead, an admin and its reviewer, from a seeded intake with reports in two parts; no browser spec drives it yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose facilitators have sent reports in two parts, so a browser spec can open the view as its lead.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/course": {
    reason:
      "An intake's Feedback tab, The whole course: the surveys before and after, how each reading landed, anonymous feedback for admins and why people gave a place back or left. Rendered by tests/feedback-course.test.mjs for the intake's lead, a co-lead, an admin, its reviewer, a facilitator, a member and the lead of another course, from a seeded intake with paired surveys, ratings and a leaving survey; no browser spec drives it yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with its before and after surveys answered and a leaving survey opened, so a browser spec can open the view as its lead and an admin.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/free": {
    reason:
      "When people are free on an intake's Groups tab: when the people coming are free by hour and by campus, the groups outlined, the best time without a group, who has confirmed their week and where they can get to, and Ask N people. Rendered by tests/intake-when-free.test.mjs for an admin, the intake's lead and its reviewer, with its counts worked out from a seeded intake; no browser spec drives it yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose people hold places with saved weeks and campuses, so a browser spec can open the view as its lead, choose a campus and filter the table.",
  },
  "/(public)/applications/[roundId]/[intakeId]/free": {
    reason:
      "Is this still when you're free?: a person holding a place on an intake checks their week and the campuses they can get to before they are placed. Rendered by tests/intake-free-confirm.test.mjs for the person with a place, an offer not answered, a place given back, a seat left, another intake, a rejected account, signed out and in a view-as session, with the session line, the day line and the mark; the route behind its button is executed by tests/availability-usual-right.test.mjs. No browser spec drives it yet.",
    coverWhen:
      "When a browser spec signs in as somebody who accepted a place, opens Check when you're free from their application page, ticks their campuses, changes their week and presses Yes, this is right.",
  },
  "/(public)/applications/[roundId]/free": {
    reason:
      "Changing when you're free: the form's own week editor on a page of its own, for somebody holding a place on a fellowship until Publish has told them their group. Rendered by tests/course-hub-when-free.test.mjs for a holder before and after placement, for somebody told, for somebody with no place, signed out and in a view-as session, with no browser spec yet.",
    coverWhen:
      "When a browser spec signs in as somebody holding a place before Publish, changes their week on this page, and the allocation board's fit marks follow it.",
  },
  "/(public)/courses": {
    reason:
      "The fellowships page lists the fellowships on the term's form and then every published course on no form, from the term's one lookup, which tests/applications-public-term.test.mjs executes, and the catalogue's own reads. What a card says about applying is held by tests/applications-d2-gamma-find-the-form.test.mjs and tests/reskin-programme-pages.test.mjs, and the course page behind a card is driven by a spec.",
    coverWhen:
      "When the catalogue lists more than one published course, so an ordering or a filter can be wrong.",
  },
  "/(public)/courses/[courseId]/apply": {
    reason:
      "The course apply page forwards to the round a course points at, which the funnel drives directly.",
    coverWhen:
      "When a course points at a round on the day that round opens and applicants arrive by the forward.",
  },
  "/(public)/courses/[courseId]/weeks/[week]": {
    reason:
      "The public week page renders published curriculum, which the October rebuild reshapes.",
    coverWhen:
      "When the October curriculum rebuild lands and the first published week is public.",
  },
  "/(public)/incubator": {
    reason:
      "The research incubator's page is words, server-rendered, with the term's dates read through the one lookup tests/applications-public-term.test.mjs executes. tests/reskin-programme-pages.test.mjs holds its closing band to the words a course's own page uses, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the incubator is first on an application form that is open on the live site, because its Apply button is then a way into the form that a browser spec should press.",
  },
  "/events/[id]/calendar": {
    reason:
      "The add-to-calendar landing page is a server render of three facts and four links, with no form and no state; every link it builds is asserted in tests/events-ics.test.mjs, and the .ics route behind the first one is unchanged.",
    coverWhen:
      "When a printed code is first pointed at an event, because from then on a broken render is read by strangers at a stall rather than by the committee.",
  },
  "/(public)/events/[id]/rsvp/[rsvpId]/cancel": {
    reason:
      "Events RSVP: /(public)/events/[id]/rsvp/[rsvpId]/cancel belongs to the flow frozen by docs/mobile-baseline-events.md, which is re-checked by hand on every touching change.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/(public)/events/[id]/rsvp/[rsvpId]/change": {
    reason:
      "Events RSVP: /(public)/events/[id]/rsvp/[rsvpId]/change belongs to the flow frozen by docs/mobile-baseline-events.md, which is re-checked by hand on every touching change.",
    coverWhen:
      "When an event next runs with a capacity and a waitlist, because a wrong decision there is a real person losing their place.",
  },
  "/(public)/join": {
    reason:
      "The Join page is static apart from the site's one subscribe form, which it uses as it stands, and two links: one to /register and one to the Students' Union's own site. A break in the page is visible to anybody who opens it.",
    coverWhen:
      "When a spec first drives a mailing list sign-up from start to finish, because this page is then the natural place for it to start.",
  },
  "/(public)/members": {
    reason:
      "The public members page is server-rendered from static content or one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/news": {
    reason:
      "The public news page is server-rendered from static content or one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/news/[slug]": {
    reason:
      "The public news article page is server-rendered from one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/privacy": {
    reason:
      "/(public)/privacy renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/(public)/privacy/v/[version]": {
    reason:
      "/(public)/privacy/v/[version] renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/(public)/privacy/versions": {
    reason:
      "/(public)/privacy/versions renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/(public)/resources": {
    reason:
      "The public resources page is server-rendered from static content or one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/sources": {
    reason:
      "The public sources index is server-rendered from one read, and a break is visible to anybody who opens it. It is also not the page a scanned code lands on: every printed code addresses a sheet directly, so this index is a convenience rather than the path that matters.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/sources/[slug]": {
    reason:
      "The public source sheet is server-rendered from one read. The property worth asserting is that an unpublished or unknown address answers calmly instead of 404ing, and that decision lives in one branch of the server fetcher rather than in the page.",
    coverWhen:
      "When a piece of printed material first carries a code pointing here, because from then on somebody standing in a hall with a poster is the person reading the answer.",
  },
  "/(public)/status": {
    reason:
      "The public status page is server-rendered from static content or one read, and a break is visible to anybody who opens it.",
    coverWhen:
      "When the public site is next restyled, which changes all of these renders in one pull request.",
  },
  "/(public)/terms": {
    reason:
      "/(public)/terms renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/(public)/terms/v/[version]": {
    reason:
      "/(public)/terms/v/[version] renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/(public)/terms/versions": {
    reason:
      "/(public)/terms/versions renders the versioned policy files, whose content tests/privacy-policy.test.mjs already pins.",
    coverWhen:
      "When one of these pages changes how it renders rather than what it says: member-journey drives the re-consent gate, and tests/privacy-policy.test.mjs pins the words.",
  },
  "/links": {
    reason:
      "The links page is checked-in rows, one read of published events and the home page's subscribe form, whose route tests/subscriptions-consent.test.mjs executes; what is new on it is the source attribution, which tests/campaign-attribution.test.mjs pins as a pure function.",
    coverWhen:
      "When scan counting or an admin-editable list of rows lands on it, because then the page writes and its content stops being a checked-in file.",
  },
  "/ai-survey/admin/totals": {
    reason:
      "The survey's totals, for the accounts on its own list; tests/ai-survey-totals.test.mjs holds what each count and share is out of, and that the page shows numbers and never a comment.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can answer and then read the totals.",
  },
  "/ai-survey/admin": {
    reason:
      "The survey's own admin page, open to a list of accounts on the survey's record and not to a role; tests/ai-survey-flow.test.mjs runs its gate, its counts and each of its actions against an in-memory datastore.",
    coverWhen:
      "When the end-to-end fixtures can put a test account on the survey's own list of accounts and pass its email check, so a spec can pilot, clear, open and download.",
  },
  "/ai-survey": {
    reason:
      "The anonymous AI at Nottingham survey: tests/ai-survey.test.mjs runs its definition, checks, export and pass, and tests/ai-survey-no-trace.test.mjs walks every file of it for a session, a cookie, a header, a log line or a time beside an answer. No spec drives it, because its email check takes only a University address.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/ai-survey/privacy": {
    reason:
      "The survey's own privacy notice, a static page drawn from the definition; tests/ai-survey.test.mjs holds that every sentence shown is filled and that a service is named only while the survey uses it.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/ai-survey/results": {
    reason:
      "Where the survey's totals will be published: one static sentence saying when, until the results page is designed.",
    coverWhen:
      "When the end-to-end harness can pass a bot check for a University address and read the code out of its mail catcher (its bypass is for its own reserved domain, which this survey refuses by design), so a spec can go from the start screen to Thank you.",
  },
  "/(app)/anonymous-feedback": {
    reason:
      "The members' form; tests/society-feedback.test.mjs renders it with this term's programmes, the roles and its words and the pointer to Ask the team, without asking who is reading.",
    coverWhen:
      "When a fixture can find the entry its member sent without anything naming the sender (a marker in the words, deleted by teardown from the waiting place), so a spec can sign a member in, open the form from the foot of Home, send it and read the thanks.",
  },
  "/(app)/admin/(admin-only)/surveys/anonymous-feedback": {
    reason:
      "The admins' page; tests/society-feedback.test.mjs renders it as an admin from what the night's move kept, never the waiting place, in at most three reads, shows the words as text, and sends every other reader to the dashboard.",
    coverWhen:
      "When a spec can run the night's move against the entry it sent (it reaches admins only from the next day), so it can open the admins' page, mark the entry dealt with, add a note and clear it out by hand.",
  },
  "/feedback/[token]": {
    reason:
      "The anonymous keep, change and drop form's page; tests/anonymous-feedback.test.mjs renders it signed out and signed in, finds the box before the questions, nothing about who is looking and nothing written, and renders a wrong, closed and destroyed form's link as one sentence.",
    coverWhen:
      "When the end-to-end fixtures seed a term after decision day with a run whose sessions are dated, so a spec can open the link at the end of the survey at the end and send the form.",
  },
  "/collaborator": {
    reason:
      "The collaborator page is reached by an invited outsider through a signed link, and the redirect half of it is asserted by the protected-route-gate battery.",
    coverWhen:
      "When an outside collaborator is next invited to an event and has to follow the signed link in.",
  },
  "/api/links/[slug]/qr": {
    reason:
      "Short links: the code's picture is drawn from the slug and read back by tests/qr-codes.test.mjs with the qr package's own decoder (it encodes /q/<slug>, never the destination, black on white), as every kind of caller.",
    coverWhen:
      "With the short-link console's spec: open a link's card, download its PNG and decode it.",
  },
  "/signs/[slug]": {
    reason:
      "Short links: the A4 sign is a server render of a name, a code and an address; tests/qr-codes.test.mjs and tests/event-door-code.test.mjs render it as every kind of caller and read its code square for square.",
    coverWhen:
      "When a sign is first printed for an event, so a broken print is found before the door.",
  },
  "/api/events/[id]/door-code": {
    reason:
      "Check-in: making an event's door code; tests/event-door-code.test.mjs drives the route as every kind of caller, the record field for field, the slug from the name and a slug that is taken, and follows the scan to the check-in page.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups, so a spec can make the code, scan it and check in.",
  },
  "/api/events/[id]/check-ins/[checkInId]": {
    reason:
      "Check-in: undo; tests/event-door-list.test.mjs undoes once, refuses twice and refuses a week after.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups, so a spec can check people in at the door on a phone.",
  },
  "/api/events/[id]/check-in": {
    reason:
      "Check-in: checking yourself in; tests/event-self-check-in.test.mjs drives it as a member with each kind of sign-up, a guest with their email's link, a wrong link, signed out and view-as, at an event that lets people and one that does not, before and after its door is opened, each way in recorded as itself, and at an event for chosen people as somebody invited, somebody not, an account not approved and a link that does not verify.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups, so a spec can scan the door code and press I'm here.",
  },
  "/events/[id]/check-in": {
    reason:
      "Check-in: the page the door code lands on is a server render with one button; tests/event-self-check-in.test.mjs renders every state, signed out naming nobody and a gone event answering with a page, and an event for chosen people naming nothing of itself to anybody it is not for.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups, so a spec can scan the door code and press I'm here.",
  },
  "/events/[id]/survey": {
    reason:
      "Surveys after events: the page a survey's QR code lands on is a server render; tests/surveys-events.test.mjs renders every state (no survey, not open, signed out naming nobody, signed in as somebody who came, signed up, neither, answered) and finds it writes nothing.",
    coverWhen:
      "When the end-to-end fixtures seed a published event with sign-ups and check-ins, so a spec can make its survey, open it and answer it with the QR code.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/preview": {
    reason:
      "The Weeks tab's old Preview as a fellow address: it reads nothing and forwards to See it as on the same week, which the week one before groups spec opens from the tab's own link; tests/course-hub-weeks-tab-week.test.mjs and tests/course-hub-weeks-intake.test.mjs drive the forward for every caller.",
    coverWhen:
      "When a printed or bookmarked preview address is found in use, so the forward itself earns a spec.",
  },
  "/(app)/see-as/[runId]/[role]": {
    reason:
      "See it as, the course home: tests/see-as-home.test.mjs draws it for each reader and holds its gate for every caller, and draws it in the browser with every request failing the test while the time question is answered and Add to calendar pressed; tests/see-as-payload-agrees.test.mjs holds what it hands the course home's view to what the real page hands it; nothing on it writes.",
    coverWhen:
      "When the emulator suite opens a course's home, so a spec can open it from See it as as an admin and a lead.",
  },
  "/(app)/see-as/[runId]/[role]/glossary": {
    reason:
      "See it as, the Glossary: tests/see-as-pages.test.mjs draws it for each reader and holds its gate for every caller; nothing on it writes.",
    coverWhen:
      "When the emulator suite opens a course's Glossary, so a spec can open it from See it as as an admin and a lead.",
  },
  "/api/courses/runs/[runId]/looked-at": {
    reason:
      "The Feedback tab's beacon, sent by its two views once they have shown: tests/feedback-tab.test.mjs drives it as every reader, a view-as session and a bad body, and draws the beacon on both views; no browser spec opens the tab yet.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake with a fixed week of check-ins, so a browser spec opens the Feedback tab as its lead.",
  },
  "/api/courses/runs/[runId]/work-read": {
    reason:
      "The team's read marks and point-outs: no page calls it yet, so no browser can press it; tests/course-read-marks.test.mjs drives it as every reader, on a course of a per-course term and on a combined form's.",
    coverWhen:
      "When the reading view of a person's week or the page of one question presses Save and next on a course of a per-course term.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/suggest": {
    reason:
      "Suggest groups on an intake's placing board, read when its dialog opens and pressed by Use these groups, an admin's or the intake's lead's; tests/intake-suggest-groups.test.mjs executes both as every kind of caller through the real make-a-group function and allocate route, with the plan campus by campus, a refusal said by name, a suggestion stale since it was shown, and that nobody is emailed.",
    coverWhen:
      "When the end-to-end fixtures can seed an intake whose people hold places with saved weeks and campuses, so a browser spec can open the placing board as its lead, press Suggest groups and use them.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/test": {
    reason:
      "Send me the test in Add a facilitator, before its email can go, an admin's or the intake's lead's press; tests/facilitator-add-by-hand.test.mjs executes it as every kind of caller, to the caller's own address only, and the record it leaves. The emulator lead journey adds a facilitator with the box unticked, which needs no test, so it never sends one.",
    coverWhen: "When a step in the emulator suite's lead journey adds a facilitator with the box ticked, sending the test first and reading it from the mail catcher.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/availability": {
    reason:
      "Ask for their availability on the list of facilitators with no group, an admin's or the intake's lead's press; tests/facilitator-add-by-hand.test.mjs executes it as every kind of caller, with once a London day and the refusal once availability is given. The emulator lead journey shows the button on the person it adds and does not press it: it emails, and only after a test.",
    coverWhen: "When a step in the emulator suite's lead journey presses Ask for their availability after the test and reads the email from the mail catcher.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form": {
    reason:
      "The card Applying to facilitate on an intake's Settings tab, an admin's or the intake's lead's; tests/facilitator-apply.test.mjs executes it as every kind of caller, with the lock refusing questions and never the closing day, and the card read only while the course is taken off or the term archived. Nothing blocks a browser step: the emulator seed already holds the intake, its lead and its settings document; the lead journey seeds the form it applies to rather than setting it on the card only because no step opens an intake's Settings tab yet, which is not covered itself.",
    coverWhen: "When a step of the emulator suite's lead journey opens the intake's Settings tab as its lead and sets the closing day and a question on the card.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form/start-from": {
    reason:
      "Start from an earlier term's questions on the card Applying to facilitate; tests/facilitator-apply.test.mjs executes it as every kind of caller, the copy by text and type, never over questions already there, and only from a term the card offered. The emulator seed's combined form asks facilitators no questions, so the card offers nothing to start from there.",
    coverWhen: "When the emulator seed's combined form has a set of questions for facilitators and a step of the lead journey presses Start from on the intake's Settings tab.",
  },
  "/api/courses/runs/[runId]/asked-again": {
    reason:
      "Asking for a piece again: no page presses it yet (the staff's reading panel that offers Ask for a new version comes after it), so no browser can press it; tests/course-ask-again.test.mjs drives it as every reader, on a course of a per-course term and on a combined form's.",
    coverWhen:
      "When the reading view of a person's week offers Ask for a new version on a course of a per-course term.",
  },
  "/api/admin/committee-suggestions": {
    reason:
      "Admin CRUD: /api/admin/committee-suggestions draws the Flags page's second view for one admin, the people facilitators suggested for the committee, and its failure lands on that admin's own screen; tests/committee-suggestions.test.mjs runs the real handler as every kind of caller, from reports sent through the real report route.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/api/admin/committee-suggestions/[uid]": {
    reason:
      "Admin CRUD: /api/admin/committee-suggestions/[uid] answers one admin's Not now, or settles a line once their Prioritise flag is saved, and its failure lands on that admin's own screen; tests/committee-suggestions.test.mjs runs the real handler as every kind of caller, with the flag route beside it.",
    coverWhen:
      "When the risk-ordered list reaches admin CRUD, which is after every applicant-facing and member-facing journey in this map is verified.",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/sessions": {
    reason:
      "Course hub: an intake's Sessions tab, every session of its run by group and by person, for its lead and admins, each cell opening that session's register. tests/course-sessions-tab.test.mjs executes the model over a run with every state a session and a week can be in, and the real page as an admin, the intake's lead, the lead of another course, its reviewer, a facilitator and a member. No browser journey reaches it yet: the emulator suite's seed holds no running course of an intake with registers to show.",
    coverWhen:
      "When the emulator seed holds a running course of an intake with a finished register, and a step of the session journey opens Sessions as the lead, reads how many came at a finished session and opens its register from the cell.",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/remind": {
    reason:
      "Remind {Name}'s Email {Name} on the invited people of an intake's Facilitators view; tests/facilitator-invitation.test.mjs executes it with its twelve hours, its three reminders and none after an answer. A browser step would have to wait twelve hours after the invitation, or seed one sent earlier.",
    coverWhen: "When a step in the emulator suite's lead journey seeds an invitation sent more than twelve hours before and reminds its person.",
  },
  "/(app)/learn/[runId]/miss": {
    reason:
      "Course hub, an intake's course: a participant's page for missing a week, with the week's other sessions to go to instead, joining online where offered and the press that says they will miss it (today's Can't make it, with no reason). tests/course-four-choices-pages.test.mjs draws it for the person with a place, somebody asked and not accepted, and the people it sends away. No browser spec seeds an intake with sessions.",
    coverWhen: "When a browser spec seeds an intake's course with sessions, signs in as a participant and opens Miss this week from the card's Can't make it.",
  },
  "/(app)/learn/[runId]/sessions": {
    reason:
      "Course hub, an intake's course: Your sessions, a participant's weeks with how each counted and Can't make it for a week to come. tests/course-four-choices-pages.test.mjs draws it for the person with a place, somebody asked and not accepted, and the people it sends away, and holds that it counts nothing. No browser spec seeds an intake with sessions.",
    coverWhen: "When a browser spec seeds an intake's course with sessions, signs in as a participant and opens Your sessions from the menu.",
  },
};

/* -------------------------------------------------------------------------
 * 3. Reading the spec modules
 * ---------------------------------------------------------------------- */

/** The two answers `SPEC.status` may give. Anything else is a broken module. */
const STATUSES = ["verified", "unverified"];

/**
 * Every spec module beside `core.mjs`, imported for its `SPEC`.
 *
 * Safe under `npm test` because `core.mjs` does no work at import: no
 * `loadEnv()`, no Firestore handle, no file read. A module that reached for a
 * credential on import would make this guard unrunnable without credentials,
 * which is why that property is written down in `core.mjs` and asserted by
 * `tests/funnel-harness-guards.test.mjs`.
 */
async function readSpecs() {
  const out = [];
  for (const entry of readdirSync(FIXTURES_DIR).sort()) {
    if (!entry.endsWith(".mjs") || entry === "core.mjs") continue;
    const mod = await import(pathToFileURL(join(FIXTURES_DIR, entry)).href);
    out.push({ rel: `scripts/e2e-fixtures/${entry}`, spec: mod.SPEC });
  }
  return out;
}

const coversOf = (spec) => [...(spec?.covers?.routes ?? []), ...(spec?.covers?.pages ?? [])];

/* -------------------------------------------------------------------------
 * 3b. The emulator browser suite
 * ---------------------------------------------------------------------- */

const EMULATOR_SUITE = "emulator browser suite";

/**
 * Every emulator spec's `covers`, as `{ rel, spec }` pairs shaped like the
 * fixture specs', so the two sources are read the same way. Always counted,
 * with no "verified" flag: the suite is run as a whole, and a spec that does not
 * pass fails the whole run, so there is no state in which one has "never passed".
 */
function readEmulatorSpecs() {
  return Object.entries(EMULATOR_COVERS).map(([file, covers]) => ({
    rel: `tests/e2e-emulators/${file}`,
    spec: { name: file.replace(/\.spec\.mjs$/, ""), covers },
  }));
}

/** key -> the emulator specs that cover it, by name. */
function emulatorCoverage() {
  const by = new Map();
  for (const { rel, spec } of readEmulatorSpecs()) {
    for (const key of coversOf(spec)) {
      by.set(key, [...(by.get(key) ?? []), `${EMULATOR_SUITE}: ${rel}`]);
    }
  }
  return by;
}

/* -------------------------------------------------------------------------
 * 4. The checks
 * ---------------------------------------------------------------------- */

test("the src/app walk finds the tree it is supposed to map", () => {
  // Without this, a walk rooted somewhere that no longer exists would find no
  // routes at all, every key would be trivially "covered", and this file would
  // pass by mapping nothing. The thresholds are far below today's counts (155
  // routes, 81 pages on 6 September 2026) and exist only to catch zero.
  assert.ok(
    ROUTE_KEYS.size > 100,
    `the walk found ${ROUTE_KEYS.size} route.ts files under src/app, which is far too few.`,
  );
  assert.ok(
    PAGE_KEYS.size > 50,
    `the walk found ${PAGE_KEYS.size} page.tsx files under src/app, which is far too few.`,
  );
});

test("every spec module declares a status this map can read", async () => {
  const specs = await readSpecs();
  assert.ok(specs.length > 0, "no spec module was found beside core.mjs.");
  for (const { rel, spec } of specs) {
    assert.ok(spec && typeof spec === "object", `${rel} exports no SPEC object.`);
    assert.ok(
      STATUSES.includes(spec.status),
      `${rel}: SPEC.status is ${JSON.stringify(spec.status)}. It must be one of ` +
        `${STATUSES.map((s) => JSON.stringify(s)).join(" or ")}. "verified" means this ` +
        "spec has passed end to end at least once, with a teardown manifest of zero; " +
        "until then it is \"unverified\" and its covers count for nothing here.",
    );
  }
});

test("a spec that has never passed is reported, and covers nothing", async () => {
  // Not a failure. Writing a spec and not running it is a normal state on the
  // day it is written. It is only dangerous when it is SILENT, because the map
  // would then read as covered while nothing had ever driven the routes.
  const specs = await readSpecs();
  const unverified = specs.filter(({ spec }) => spec?.status === "unverified");
  for (const { rel, spec } of unverified) {
    console.log(
      `[e2e-coverage] spec written, never run: ${spec.name} (${rel}): ` +
        `${coversOf(spec).join(", ") || "nothing declared"}`,
    );
  }
  const verified = specs.filter(({ spec }) => spec?.status === "verified");
  console.log(
    `[e2e-coverage] ${verified.length} of ${specs.length} spec module(s) are verified and ` +
      "count towards the map.",
  );
});

test("every auth battery is declared, and everything it names exists", () => {
  const files = readdirSync(BATTERIES_DIR)
    .filter((name) => name.endsWith(".test.mjs"))
    .sort();
  assert.ok(files.length > 0, `no batteries found under ${relative(REPO_ROOT, BATTERIES_DIR)}.`);

  // Both directions. A battery with no entry is a battery whose coverage this
  // map cannot see; an entry with no battery is a claim about a file somebody
  // deleted.
  for (const name of files) {
    assert.ok(
      AUTH_BATTERIES[name],
      `scripts/e2e/tests/${name} has no AUTH_BATTERIES entry, so whatever it drives is ` +
        "invisible to this map. Read it and add one naming the routes it exercises.",
    );
  }
  for (const name of Object.keys(AUTH_BATTERIES)) {
    assert.ok(
      files.includes(name),
      `AUTH_BATTERIES names scripts/e2e/tests/${name}, which does not exist. Delete the ` +
        "entry, or point it at the file that replaced it.",
    );
  }

  for (const [name, battery] of Object.entries(AUTH_BATTERIES)) {
    assert.ok(
      typeof battery.why === "string" && battery.why.length >= 25,
      `AUTH_BATTERIES["${name}"].why must say what the battery protects.`,
    );
    for (const key of battery.drives) {
      assert.ok(
        ALL_KEYS.has(key),
        `AUTH_BATTERIES["${name}"] drives ${JSON.stringify(key)}, which is not a route or ` +
          "page in src/app. Keys are the src/app path with /route.ts or /page.tsx removed.",
      );
    }
    for (const key of battery.redirectOnly ?? []) {
      assert.ok(
        ALL_KEYS.has(key),
        `AUTH_BATTERIES["${name}"].redirectOnly names ${JSON.stringify(key)}, which is not ` +
          "a page in src/app.",
      );
    }
    for (const [path, why] of Object.entries(battery.unmappedPaths ?? {})) {
      assert.ok(
        why.length >= 25,
        `AUTH_BATTERIES["${name}"].unmappedPaths["${path}"] needs a written reason.`,
      );
      // The one thing worth asserting about an unmapped path: that it is still
      // unmapped. A page landing there turns a declared hole into real
      // coverage nobody recorded.
      const asPageKeys = [...PAGE_KEYS.keys()].filter((key) =>
        key.replace(/\/\([^)]+\)/g, "") === path,
      );
      assert.equal(
        asPageKeys.length,
        0,
        `AUTH_BATTERIES["${name}"].unmappedPaths lists ${path} as having no page, but ` +
          `${asPageKeys.join(", ")} now serves it. Move it into drives or redirectOnly.`,
      );
    }
  }
});

test("every route and page is exercised, or written down as a gap", async () => {
  const specs = await readSpecs();
  const verified = specs.filter(({ spec }) => spec?.status === "verified");
  const unverified = specs.filter(({ spec }) => spec?.status !== "verified");

  /** key -> what exercises it, for the summary and the failure messages. */
  const exercised = new Map();
  for (const { rel, spec } of verified) {
    for (const key of coversOf(spec)) {
      exercised.set(key, `${spec.name} (${rel})`);
    }
  }
  for (const [name, battery] of Object.entries(AUTH_BATTERIES)) {
    for (const key of battery.drives) {
      const before = exercised.get(key);
      exercised.set(key, before ? `${before}, scripts/e2e/tests/${name}` : `scripts/e2e/tests/${name}`);
    }
  }
  for (const [key, suites] of emulatorCoverage()) {
    const before = exercised.get(key);
    exercised.set(key, before ? `${before}, ${suites.join(", ")}` : suites.join(", "));
  }

  const gaps = [];
  for (const [key, file] of ALL_KEYS) {
    if (exercised.has(key)) continue;
    if (NOT_COVERED[key]) continue;
    const claimed = unverified
      .filter(({ spec }) => coversOf(spec).includes(key))
      .map(({ rel }) => rel);
    gaps.push(
      `${key} (${file}) is exercised by nothing and has no NOT_COVERED entry.` +
        (claimed.length > 0
          ? ` ${claimed.join(", ")} ${claimed.length === 1 ? "claims" : "claim"} it, but ` +
            `${claimed.length === 1 ? "its" : "their"} SPEC.status is "unverified", so it ` +
            "counts for nothing until the spec has passed once."
          : " Write a spec for it, or add an entry saying why it is uncovered and what " +
            "would trigger covering it."),
    );
  }

  const byEmulator = emulatorCoverage();
  const onlyEmulator = [...byEmulator].filter(([key, suites]) => exercised.get(key) === suites.join(", ")).map(([key]) => key);
  console.log(
    `[e2e-coverage] ${exercised.size} of ${ALL_KEYS.size} routes and pages are exercised ` +
      `(${byEmulator.size} by the ${EMULATOR_SUITE}, ${onlyEmulator.length} of them by it alone); ` +
      `${Object.keys(NOT_COVERED).length} are written down as gaps.`,
  );
  assert.deepEqual(gaps, [], `\n${gaps.join("\n")}\n`);
});

test("no NOT_COVERED entry has gone stale", async () => {
  const specs = await readSpecs();
  const verified = specs.filter(({ spec }) => spec?.status === "verified");
  const stale = [];

  for (const key of Object.keys(NOT_COVERED)) {
    if (!ALL_KEYS.has(key)) {
      stale.push(
        `${key} is in NOT_COVERED but is no longer a route or page in src/app. It moved or ` +
          "was deleted, and its reason went with it. Delete the entry, or re-key it.",
      );
      continue;
    }
    const by = verified.filter(({ spec }) => coversOf(spec).includes(key));
    if (by.length > 0) {
      stale.push(
        `${key} is in NOT_COVERED and is also covered by ${by
          .map(({ spec }) => spec.name)
          .join(", ")}, which is verified. A key is covered or it is a written-down gap, ` +
          "never both: delete the entry in the same pull request as the spec that covers it.",
      );
    }
    const byEmulatorSuite = emulatorCoverage().get(key) ?? [];
    if (byEmulatorSuite.length > 0) {
      stale.push(
        `${key} is in NOT_COVERED and is also covered by ${byEmulatorSuite.join(", ")}. A key is ` +
          "covered or it is a written-down gap, never both: delete the entry in the same pull " +
          "request as the spec that covers it.",
      );
    }
    // A battery's own routes are covered the same way, minus the pages it only
    // ever sees a redirect from, which are deliberately in both lists.
    for (const [name, battery] of Object.entries(AUTH_BATTERIES)) {
      if (battery.drives.includes(key)) {
        stale.push(
          `${key} is in NOT_COVERED and is driven by scripts/e2e/tests/${name}. Delete the ` +
            "entry: a route a battery exercises is covered.",
        );
      }
    }
  }
  assert.deepEqual(stale, [], `\n${stale.join("\n")}\n`);
});

test("no key is written twice in one object of this file, read from its source", () => {
  // An object keeps the later of two equal keys and drops the earlier
  // without a word, so the earlier entry is dead text that can say something
  // else (a reason, a trigger) and nothing here would read it.
  const sample = duplicateKeysInText('const x = { "/a": { reason: "one" }, b: 1, "/a": { reason: "two" } };');
  assert.deepEqual(sample.duplicates, [{ key: "/a", lines: [1, 1] }], "the scan is not reading");
  const { duplicates, unresolved } = duplicateKeysIn(fileURLToPath(import.meta.url));
  assert.deepEqual(unresolved, [], "a computed key here cannot be compared without running the file: write it as a string");
  assert.deepEqual(
    duplicates.map(({ key, lines }) => `${key} (lines ${lines.join(", ")})`),
    [],
    "a key written twice in one object: keep one entry, with what is true",
  );
});

test("every NOT_COVERED entry carries a real reason and a real trigger", () => {
  const bad = [];
  for (const [key, entry] of Object.entries(NOT_COVERED)) {
    if (typeof entry?.reason !== "string" || entry.reason.trim().length < 25) {
      bad.push(
        `${key}: reason must be a sentence saying why the gap is acceptable today, not ` +
          `${JSON.stringify(entry?.reason)}.`,
      );
    }
    if (typeof entry?.coverWhen !== "string" || entry.coverWhen.trim().length < 15) {
      bad.push(
        `${key}: coverWhen must name the trigger that closes the gap, not ` +
          `${JSON.stringify(entry?.coverWhen)}. A trigger is a thing that happens ` +
          "(a rebuild lands, a real export arrives, a spec reaches this screen), never " +
          "an intention.",
      );
    }
    /**
     * THE CIRCULAR TRIGGER, which the length check above cannot see. "When a
     * course spec drives /api/courses/[courseId]/publish for a seeded run" is
     * eighty characters of nothing: it says the gap closes when somebody
     * closes it. A trigger names an event OUTSIDE this file (a rebuild lands,
     * a cohort starts, a real export arrives, the risk-ordered list gets
     * here), and the cheapest tell of the circular kind is that it recites its
     * own key back. So a coverWhen may not name the route or page it belongs
     * to. The `reason` may, and does: that one is allowed to describe the
     * surface.
     */
    if (typeof entry?.coverWhen === "string" && entry.coverWhen.includes(key)) {
      bad.push(
        `${key}: coverWhen names its own key back, which makes it circular: it says the gap ` +
          "closes when somebody closes it. Name the event that will prompt the spec instead " +
          "(a rebuild landing, a cohort starting, a real export arriving, the risk-ordered " +
          "list reaching this group).",
      );
    }
    for (const field of Object.keys(entry ?? {})) {
      assert.ok(
        ["reason", "coverWhen"].includes(field),
        `${key}: unknown field ${JSON.stringify(field)}. An entry is { reason, coverWhen }.`,
      );
    }
  }
  assert.deepEqual(bad, [], `\n${bad.join("\n")}\n`);
});

test("every covers key resolves to a route or page that exists", async () => {
  // Also checked by tests/funnel-harness-guards.test.mjs, on purpose. That one
  // is the SPEC contract; this one is the map. They agree today, and the day
  // somebody relaxes one of them the other still fails.
  const specs = await readSpecs();
  const wrong = [];
  for (const { rel, spec } of specs) {
    for (const key of spec?.covers?.routes ?? []) {
      if (!ROUTE_KEYS.has(key)) wrong.push(`${rel}: covers.routes names ${key}, which is not a route.`);
    }
    for (const key of spec?.covers?.pages ?? []) {
      if (!PAGE_KEYS.has(key)) wrong.push(`${rel}: covers.pages names ${key}, which is not a page.`);
    }
  }
  assert.deepEqual(wrong, [], `\n${wrong.join("\n")}\n`);
});

test("the pages a battery only redirects off are written down as such", async () => {
  const specs = await readSpecs();
  const covered = new Set([
    ...specs.filter(({ spec }) => spec?.status === "verified").flatMap(({ spec }) => coversOf(spec)),
    ...emulatorCoverage().keys(),
  ]);
  // The trap this closes: counting a 307 as coverage. The protected-route-gate
  // battery requests /dashboard and friends as a signed-out visitor and
  // asserts the redirect. Nothing renders. So each of those pages stays a
  // written-down gap, and its reason has to SAY that the redirect is all that
  // is asserted, or the next reader will take the entry as pessimism and
  // delete it.
  const missing = [];
  for (const [name, battery] of Object.entries(AUTH_BATTERIES)) {
    for (const key of battery.redirectOnly ?? []) {
      // A verified spec that really drives the page settles the question: the
      // page is covered, the redirect note is moot, and the stale check above
      // has already required the NOT_COVERED entry to be gone.
      if (covered.has(key)) continue;
      const entry = NOT_COVERED[key];
      if (!entry) {
        missing.push(
          `${key} is redirect-only for scripts/e2e/tests/${name} and has no NOT_COVERED ` +
            "entry. A redirect is not coverage of the page behind it.",
        );
        continue;
      }
      if (!/redirect/i.test(entry.reason)) {
        missing.push(
          `${key}: scripts/e2e/tests/${name} asserts only the signed-out redirect off this ` +
            "page, and the NOT_COVERED reason does not say so.",
        );
      }
    }
  }
  assert.deepEqual(missing, [], `\n${missing.join("\n")}\n`);
});

test("every emulator spec declares what it covers, and every entry names a spec", () => {
  const files = readdirSync(EMULATOR_SPECS_DIR).filter((name) => name.endsWith(".spec.mjs")).sort();
  assert.ok(files.length > 0, "no emulator spec was found under tests/e2e-emulators.");
  const wrong = [];
  for (const file of files) {
    if (!EMULATOR_COVERS[file]) {
      wrong.push(`tests/e2e-emulators/${file} has no entry in scripts/e2e/emulators/covers.mjs, so whatever it drives is invisible to this map.`);
    }
  }
  for (const file of Object.keys(EMULATOR_COVERS)) {
    if (!files.includes(file)) wrong.push(`scripts/e2e/emulators/covers.mjs names ${file}, which is not a spec under tests/e2e-emulators.`);
  }
  for (const [file, covers] of Object.entries(EMULATOR_COVERS)) {
    for (const field of Object.keys(covers)) {
      if (!["routes", "pages"].includes(field)) wrong.push(`${file}: unknown field ${JSON.stringify(field)}; a covers is { routes, pages }.`);
    }
    for (const key of covers.routes ?? []) {
      if (!ROUTE_KEYS.has(key)) wrong.push(`${file}: covers.routes names ${key}, which is not a route.`);
    }
    for (const key of covers.pages ?? []) {
      if (!PAGE_KEYS.has(key)) wrong.push(`${file}: covers.pages names ${key}, which is not a page.`);
    }
    const listed = [...(covers.routes ?? []), ...(covers.pages ?? [])];
    if (new Set(listed).size !== listed.length) wrong.push(`${file}: a key is listed twice.`);
    if (listed.length === 0) wrong.push(`${file}: covers is empty, so the spec claims to cover nothing.`);
  }
  assert.deepEqual(wrong, [], `\n${wrong.join("\n")}\n`);
});

test("every key an emulator spec claims is an address the spec, or a helper it imports, really writes down", () => {
  // The same check a fixture spec's covers gets (the key exists) AND a stronger one, because these specs are plain
  // text that can be read: each claimed key has to fit a path the spec's own source passes to a request or a page
  // visit, with its constants written back in (tests/lib/emulatorSpecRequests.mjs). A key claimed from memory fails.
  // It reads what is written, not what ran: a constant written and never used would still be read, which is why each
  // list is made by hand from the requests that get a real answer, and this check only stops a claim with no address behind it.
  const keys = [...ALL_KEYS.keys()];
  const claimed = [];
  for (const [file, covers] of Object.entries(EMULATOR_COVERS)) {
    const requested = new Set(keysRequestedBy(join(EMULATOR_SPECS_DIR, file), keys));
    for (const key of [...(covers.routes ?? []), ...(covers.pages ?? [])]) {
      if (!requested.has(key)) claimed.push(`${file} claims ${key}, but no address in the spec or its helpers is a request for it.`);
    }
  }
  assert.deepEqual(claimed, [], `\n${claimed.join("\n")}\n`);
  // The reader itself: it has to find something, or every claim would fail for the same reason, and a reader that
  // found nothing for a spec would be a check that passes by looking at nothing.
  for (const file of Object.keys(EMULATOR_COVERS)) {
    assert.ok(keysRequestedBy(join(EMULATOR_SPECS_DIR, file), keys).length > 0, `${file}: the reader found no address at all`);
  }
});

test("the reader of what a spec requests tells a static route from a dynamic one, and a claim with no address fails", () => {
  assert.ok(pathMatchesKey("/api/x/terms", "/api/x/[id]"), "a dynamic key takes any one segment");
  assert.ok(!pathMatchesKey("/api/x/terms/more", "/api/x/[id]"), "a longer path is another address");
  assert.ok(!pathMatchesKey("/api/x/\u0001", "/api/x/terms"), "an id in place of a segment is not a request for a static route");
  assert.deepEqual(keySegments("/(app)/admin/(tabs)/review"), ["admin", "review"], "route groups are not in an address");
  // The claim check, run on a key no spec writes down.
  const spec = join(EMULATOR_SPECS_DIR, "smoke.spec.mjs");
  assert.ok(!keysRequestedBy(spec, ["/api/admissions/forms/terms"]).includes("/api/admissions/forms/terms"));
  // A static sibling wins: `/api/admissions/forms/terms` is not a request for `/api/admissions/forms/[roundId]`.
  const negative = join(EMULATOR_SPECS_DIR, "negative.spec.mjs");
  const both = ["/api/admissions/forms/terms", "/api/admissions/forms/[roundId]"];
  assert.deepEqual(keysRequestedBy(negative, both), ["/api/admissions/forms/terms"]);
});
