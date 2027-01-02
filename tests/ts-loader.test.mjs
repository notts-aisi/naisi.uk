/**
 * The shared TypeScript loader: `tests/lib/tsLoader.mjs`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What is worth executing here
 *
 * The loader exists because fifty hand-copied versions of it could not read a
 * `.tsx`, and the failure that produced was the worst shape a test failure
 * comes in: the FIRST email template a suite's graph reached killed the whole
 * FILE with a bare `SyntaxError` at import time, before one test ran. It looked
 * like a broken suite rather than a missing compiler option, and the way out
 * everybody found was to stub the template. That is a stub whose only reason to
 * exist is that the tool cannot read the file, which means the template is
 * never executed by anything and a change to it is never noticed.
 *
 * So the class is closed here rather than asserted in prose:
 *
 *  1. a real `.tsx` template compiles and RENDERS through the loader;
 *  2. the same template renders when it is reached the way production reaches
 *     it, through a `.ts` server helper that imports it. That is the exact
 *     failure that bit twice while the worksheet routes were being built;
 *  3. the two resolution rules that make (1) and (2) work are pinned on a
 *     fixture pair of their own: a `.ts` importing a relative `.tsx` with no
 *     extension finds it, and a local import that is NOT TypeScript (a
 *     stylesheet, which every client module's graph reaches within a step or
 *     two) is refused by name instead of being fed to the compiler as if it
 *     were code;
 *  4. a stub still wins over a real module, because every suite's fakes (the
 *     transport, the Admin SDK, the session) depend on that and a loader that
 *     resolved eagerly would put mail on the wire;
 *  5. no file that imports the shared loader also carries a copy of the old
 *     one, AND no file outside the frozen list below carries a copy at all.
 *     Two loaders in one file is the confusion this change removes; a
 *     forty-fourth copy is the class itself coming back, in the one shape a
 *     check that only looks at adopters would never see. A tree walk is what
 *     keeps both out once nobody remembers why.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { createLoader } from "./lib/tsLoader.mjs";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));

/** Nothing in this file reaches a project, a bucket or an inbox. */
const DOORS = [
  ["server-only", "export {};"],
  [
    "@/lib/email/send",
    "export async function sendEmail(args) {\n  (globalThis.__sent ||= []).push(args);\n}",
  ],
  ["@/lib/push/taskNotifications", "export async function mirrorTaskEmailToPush() {}"],
  ["@/lib/firestore/taskEmailConfig", "export async function isTaskEmailEnabled() {\n  return true;\n}"],
  [
    "@/lib/email/taskMembership",
    "export async function resolveTaskUsers(db, uids) {\n" +
      "  return new Map(uids.map((uid) => [uid, { email: `${uid}@example.com`, displayName: 'Ada' }]));\n" +
      "}",
  ],
];

const TEMPLATE_PROPS = {
  recipientName: "Ada",
  worksheetTitle: "Week 3: scaling laws",
  reviewerName: "Sam",
  link: "https://naisi.uk/worksheets/respond/circ1",
};

// ---------------------------------------------------------------------------
// The loader itself
// ---------------------------------------------------------------------------

describe("the shared loader reads JSX", () => {
  test("a real `.tsx` template compiles and renders to HTML", async () => {
    const { loadTs } = createLoader({ stubs: DOORS });
    const { default: WorksheetFeedbackEmail } = await loadTs(
      "emails/WorksheetFeedbackEmail.tsx",
    );

    const html = await render(WorksheetFeedbackEmail(TEMPLATE_PROPS));

    assert.match(
      html,
      /Read the feedback/,
      "the button that takes somebody to the respond page is the whole point of this message",
    );
    assert.match(html, /Week 3: scaling laws/);
    assert.match(
      html,
      /<html/i,
      "the chrome came from the real `EmailChrome.tsx`, reached as a relative `.tsx` import",
    );
    assert.doesNotMatch(
      html,
      /Sam has written/,
      "the feedback words themselves stay on the respond page; the email only says there are some",
    );
  });

  test("the same template renders when a `.ts` server helper reaches it", async () => {
    // The failure this loader was built for, executed. `notify.ts` is a plain
    // `.ts` module that imports four `.tsx` templates by alias, and each of
    // those imports `./EmailChrome` relatively: a `.ts` entry, an aliased
    // `.tsx`, and a relative `.tsx` beneath it. Every hand-copied loader died
    // on the first of those with a `SyntaxError`, and the four suites that hit
    // it stubbed the templates to get moving, which left the rendering of a
    // real message untested by anything.
    //
    // (The `.ts` importing a relative `.tsx` is the same shape, pinned on its
    // own against a fixture in the test below: `src` has no server-side
    // example to load here, because the seven `.ts` files that import a
    // relative `.tsx` are all client modules whose graphs reach CSS modules.)
    const { loadTs } = createLoader({ stubs: DOORS });
    const { notifyWorksheetEvent } = await loadTs("lib/worksheets/notify.ts");

    globalThis.__sent = [];
    const result = await notifyWorksheetEvent(
      {},
      {
        circulation: {
          title: "Week 3: scaling laws",
          notifications: { feedbackReturned: { email: true, push: false } },
        },
        circulationId: "circ1",
        event: "feedbackReturned",
        recipientUids: ["member1"],
        actor: { uid: "staff1", displayName: "Sam" },
      },
    );

    assert.deepEqual(result, { sent: 1, failed: 0, optedOut: 0 });
    assert.equal(globalThis.__sent.length, 1);

    const html = await render(globalThis.__sent[0].react);
    assert.match(
      html,
      /Read the feedback/,
      "the element the send path handed the transport is the real template, rendered",
    );
    assert.equal(globalThis.__sent[0].to, "member1@example.com");
  });

  test("a stub still wins over a real module", async () => {
    // The specifier is matched as WRITTEN, before anything is resolved, so a
    // relative key stubs that import from whichever file wrote it. Every suite
    // depends on this for its doors: `@/lib/email/send` resolves to a real
    // module that would reach a transport, and a loader that preferred the file
    // on disk would put mail on the wire from `npm test`.
    const { loadTs } = createLoader({
      stubs: [
        ...DOORS,
        [
          "./EmailChrome",
          "export default function EmailChrome(props) {\n  return props.children;\n}\n" +
            "export const emailLinkStyle = {};",
        ],
      ],
    });
    const { default: WorksheetFeedbackEmail } = await loadTs(
      "emails/WorksheetFeedbackEmail.tsx",
    );

    const html = await render(WorksheetFeedbackEmail(TEMPLATE_PROPS));

    assert.match(html, /Read the feedback/, "the template itself is still the real one");
    assert.doesNotMatch(
      html,
      /<html/i,
      "the chrome came from the stub, so the real `EmailChrome.tsx` was never loaded",
    );
  });

  test("a `.ts` module reaches a relative `.tsx` neighbour", async () => {
    // The literal case, on a two-file fixture: `entry.ts` imports `./Panel`
    // with no extension, so the loader tries `.ts`, misses, and has to accept
    // the `.tsx`. Both halves matter and both used to fail: without the
    // candidate the import is unresolvable, and without the JSX option the
    // neighbour dies as a `SyntaxError`.
    const { loadTs } = createLoader();
    const { panelFor } = await loadTs(join(TESTS_DIR, "fixtures", "ts-loader", "entry.ts"));

    const element = panelFor("Ada");
    assert.equal(
      element.type,
      "span",
      "the `.tsx` compiled to an element rather than being read as a type assertion",
    );
    assert.equal([element.props.children].flat().join(""), "Hello Ada");
  });

  test("a local import that is not TypeScript is refused by name", async () => {
    // A stylesheet is ON DISK, so a loader that accepted the bare path would
    // hand `transpileModule` some CSS and the reader would get a parse error
    // from inside a `data:` URL with nothing naming the import. Refusing it
    // here is what turns that into one readable line.
    const { loadTs } = createLoader();
    await assert.rejects(
      () => loadTs(join(TESTS_DIR, "fixtures", "ts-loader", "notTypeScript.ts")),
      /"\.\/panel\.module\.css"[\s\S]*is not TypeScript/,
    );
  });

  test("a module that is not there is named, rather than failing as something else", async () => {
    const { loadTs } = createLoader({ stubs: DOORS });
    await assert.rejects(
      () => loadTs("lib/worksheets/thereIsNoSuchModule.ts"),
      /no module at src\/lib\/worksheets\/thereIsNoSuchModule\.ts/,
    );
  });

  test("a module's address does not grow with what it imports", async () => {
    // Each module used to be a `data:` URL with the address of everything it
    // imported written inside it, so an address held the whole graph beneath
    // it and the largest suite ran out of memory while loading. A module is
    // now a file named by its own text: its address is short, and the
    // importer's is no longer than the module it imports.
    const { loadTs } = createLoader();
    const { address, imported } = await loadTs(join(TESTS_DIR, "fixtures", "ts-loader", "addressOfImporter.ts"));
    for (const url of [address, imported]) {
      assert.ok(url.startsWith("file:"), `${url.slice(0, 40)} is not a file's address`);
      assert.ok(url.length < 400, `an address of ${url.length} characters`);
    }
    assert.notEqual(address, imported);
    assert.ok(!address.includes(imported), "the importer's address holds the address of what it imports");
    // The same text is the same module, as it was when an address was the text.
    const again = await createLoader().loadTs(join(TESTS_DIR, "fixtures", "ts-loader", "address.ts"));
    assert.equal(again.address, imported);
  });
});

// ---------------------------------------------------------------------------
// The guard: one loader per file, and the register of who uses this one
// ---------------------------------------------------------------------------

/**
 * Every suite that imports the shared loader, and why.
 *
 * The seven below are the files this change migrated. Six of them have a `.tsx`
 * in their module graph and had already paid for the missing JSX option, either
 * with template stubs standing in for code nothing executed or with a door
 * stubbed a step earlier than the suite wanted. Those stubs are gone; the doors
 * each suite still fakes (the transport, the Admin SDK handle, the session, the
 * impersonation guard, `firebase-admin` sentinels) stayed, because those are
 * about reaching the outside world rather than about reading a file. The
 * seventh, `worksheet-aggregate`, is the third suite over a tree whose other
 * routes reach the templates, and it moved with its siblings.
 *
 * The list is checked BOTH WAYS: an entry naming a file that no longer imports
 * the loader fails, and a suite importing the loader with no entry fails. A
 * list that can only grow is a list nobody trusts, and the reason column is
 * what makes the next person's decision to adopt it legible.
 *
 * The forty-one suites that still carry their own copy are not required to
 * migrate. That they pass at all is the proof their graphs stop short of a
 * `.tsx`, so a wholesale rewrite would be a large diff with no failure behind
 * it. They move when they next need to change, and until then they are held
 * still by `LEGACY_LOADERS` below.
 */
const USERS = new Map([
  [
    "intake-link-answers.test.mjs",
    "renders the link an applicant gave to HTML, a .tsx component, to show a stored http address gets no button on a per-course screen",
  ],
  [
    "week-editor-words.test.mjs",
    "loads the converter between a week's words and the text editor's document and the editor's extensions (.ts), and " +
      "renders a Text's drawing and its panel (.tsx), with their stylesheets and Next's link stubbed, beside the Weeks tab " +
      "world's loader for the Save",
  ],
  [
    "week-editor-words-guard.test.mjs",
    "runs the converter and the reader of weeks (.ts modules) over every week the tree's fixtures build, the Markdown " +
      "paste among them; only `server-only` is stubbed",
  ],
  [
    "week-editor-paste.test.mjs",
    "runs the paste module and the converter (.ts) over the clipboard fixtures, the paste's extension and the editor's " +
      "schema (.ts) through the editor's own model, beside the Weeks tab world's loader for the store and the Save; only " +
      "`server-only` is stubbed",
  ],
  [
    "answers-plain-text.test.mjs",
    "renders the answer renderer, the link an applicant gave and the format hint, .tsx components, to HTML over " +
      "tables of hostile answers, with their stylesheets stubbed",
  ],
  [
    "week-editor-sections-and-readings.test.mjs",
    "besides the Weeks tab world's loader, it loads the week editor's panel and the section, reading and reflection " +
      "kinds (.tsx) on their own with React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link, the browser's " +
      "database and every stylesheet stood in, so each form is pressed and typed into over the page's own store",
  ],
  [
    "week-editor-kind-fields.test.mjs",
    "loads the week editor's list of kinds (kindList.ts, which reaches every kind's and panel's .tsx) with Next's link and " +
      "navigation, the browser's database and every stylesheet stood in, to ask `kindHasForm` which kinds have a form",
  ],
  [
    "week-editor-tasks-and-answers.test.mjs",
    "besides the Weeks tab world's loader, it loads the week editor's panel and the task, link box and written answer " +
      "kinds (.tsx) on their own with React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link, the browser's " +
      "database, the words slot and every stylesheet stood in, so each form is pressed and typed into over the page's own store",
  ],
  [
    "answers-question-maths.test.mjs",
    "runs the question maths module, a .ts module that imports KaTeX for real, and renders QuestionText, a .tsx " +
      "component, with the server-only marker stubbed",
  ],
  [
    "answers-word-range.test.mjs",
    "runs the word-range functions and the form's own countWords, .ts modules, and renders the word meter, a .tsx " +
      "component, with its stylesheet stubbed",
  ],
  [
    "rich-text-link-href.test.mjs",
    "runs the rich-text editor's link box rule, a .ts module, as a plain function, and reads a course email's seed " +
      "wording, another .ts module, to hold that a link to one token is saved and read back as the token alone",
  ],
  [
    "course-publish-refusal-words.test.mjs",
    "loads the three emails' composers and the words around Publish, .ts modules, to ask each composer every problem it " +
      "knows and say each sentence to an admin and to a lead",
  ],
  [
    "course-offer.test.mjs",
    "loads the hub's own route, a .ts module, for the pure rule that decides an offer; the route's graph is the " +
      "hub's whole reach, which the shared loader compiles to one file a module",
  ],
  [
    "course-own-application.test.mjs",
    "loads the route that sends a person their own application to a run and the collection's module, .ts modules, " +
      "with the session, the Admin SDK handle and Next's response stood in, to hold the answer to the projection's keys; " +
      "and the apply form's hook (.ts) with React's hooks drawn by hand (tests/lib/handRenderer.mjs) and the signed-in " +
      "user stood in, to run it against answers of the route",
  ],
  [
    "certificate-needs-one-function.test.mjs",
    "runs the words of a certificate's rule and the course page's Apply view, .ts modules, renders the Apply block, a .tsx " +
      "component, with its stylesheets and Next's link stubbed, and runs the one function that says what a certificate needs",
  ],
  [
    "ai-survey-totals.test.mjs",
    "runs the AI at Nottingham survey's totals as a plain function, a .ts module, to hold what each count and each " +
      "share is out of",
  ],
  [
    "ai-survey-flow.test.mjs",
    "runs the AI at Nottingham survey's email check, saving and admin actions, which are .ts modules, against an " +
      "in-memory datastore, with the Admin SDK's module, the session and the mail door stubbed",
  ],
  [
    "ai-survey.test.mjs",
    "runs the AI at Nottingham survey's definition, address rule, page checks, export and browser pass as plain " +
      "functions, with the server-only marker and the Admin SDK's module stubbed because the pass and the store " +
      "import them",
  ],
  [
    "course-week-emails.test.mjs",
    "runs the week's emails' timing, words and what a week asks for as plain functions, and renders their one " +
      "template, a .tsx component, to read every combination of missing facts as an inbox would",
  ],
  [
    "course-week-work.test.mjs",
    "runs the week you submit's model, lock and words as plain functions, which are .ts modules this loader " +
      "compiles, beside the written answers world that executes Submit, Reopen and the tick route",
  ],
  [
    "course-written-answer-readers.test.mjs",
    "runs the Coursework tab's person-page builder (`personWeeks`, a .ts module this loader compiles) with a " +
      "stored answer full of words that must not leave the server, to prove the page is handed none of them",
  ],
  [
    "admissions-form-fence.test.mjs",
    "executes every older round route against a stored application form and against a round " +
      "of the older kind, with the session, the Admin SDK handle and every sending door faked, " +
      "because whether a form is refused before anything is written is decided by the handler " +
      "that runs; it also renders the two notices the older pages return for a form, which " +
      "are .tsx components and need the JSX option this loader sets",
  ],
  [
    "application-decision-lifetime.test.mjs",
    "executes the whole account cascade against a store that records each committed batch as " +
      "a unit, to prove a decision document leaves in the same batch as the application it is " +
      "about; its graph is `accountDeletion.ts` and every collection helper it imports, and " +
      "the Admin SDK sentinels are its only stub, because atomicity proved against a copy of " +
      "the sweep would say nothing about the sweep that ships",
  ],
  [
    "applications-access.test.mjs",
    "executes src/lib/applications/access.ts and roles.ts with the real eligibility bar " +
      "underneath, against a cast that includes a lead who lost their standing, and the roles " +
      "writer against an in-memory Firestore, because who may read applications is decided " +
      "by the code that runs and not by its comments",
  ],
  [
    "applications-apply-draft.test.mjs",
    "executes the draft clean-up (src/lib/applications/applicant/draft.ts, account.ts, keys.ts) " +
      "against a small form, including ids that are only the names of things every object " +
      "inherits, because what a save may store is decided by the code that runs",
  ],
  [
    "applications-apply-form.test.mjs",
    "executes the applicant form's pure helpers (step names, availability wording, the typed " +
      "route into the grid, the lines on the last step) against the sample term, because they " +
      "have to produce the boards' own words",
  ],
  [
    "applications-apply-projection.test.mjs",
    "executes the three applicant projections over a form, a question set and an application " +
      "whose every staff-only field carries a marker, because only running them shows no " +
      "marker survives",
  ],
  [
    "applications-apply-routes.test.mjs",
    "executes the applicant's GET, PUT and send handlers with the real gate, rate limiter and " +
      "application modules against an in-memory Firestore, because the two copies and the " +
      "counters are transactions and only running them shows what was written",
  ],
  [
    "applications-blind-first.test.mjs",
    "executes the review screen's read, the review save, a programme's list and its settings " +
      "route as leads and reviewers who are not admins, against an in-memory term with every " +
      "kind of programme that has nothing to score, because whose scores and comments somebody " +
      "is sent before they have saved a review of their own is decided by the code that runs",
  ],
  [
    "applications-d2-delta-join.test.mjs",
    "executes the rules of joining on the application form (src/lib/applications/applicant/join.ts: " +
      "what stops a join request, what is sent as one, what is kept while somebody signs in, " +
      "what holds a send) against the contract's own About you rules and the site's notification " +
      "defaults, because each is a promise only running the function shows is kept",
  ],
  [
    "applications-d2-gamma-find-the-form.test.mjs",
    "executes the form lookup, the older round lookup, the catalogue's fetcher and the flattener a public " +
      "course page calls, against a database that records its reads, and renders the page's call to " +
      "action and the dashboard's applications card (both .tsx) to HTML, because what the Apply button " +
      "says and where it leads in each state of the form is decided by the code that runs",
  ],
  [
    "applications-decision-day-emails.test.mjs",
    "executes the pure email copy and the settings page's projection against the same form, " +
      "and renders the three decision-day templates through the real `@react-email/components`, " +
      "because what an applicant reads is the property under test and the templates are `.tsx`",
  ],
  [
    "applications-decision-day-plan.test.mjs",
    "executes the pure decision-day modules (the line-up, what may be picked for a pooled " +
      "person, why the send is held, the sentences built from numbers) against a small term " +
      "and against the 122 applicants the design was drawn for",
  ],
  [
    "applications-decision-day-pool.test.mjs",
    "executes the pooled outcome writer, the board builder and the pool route against an " +
      "in-memory Firestore, with the real access predicates underneath, because what matters " +
      "is what is written where and what is read before the gate",
  ],
  [
    "applications-decision-day-send.test.mjs",
    "executes the decision-day send, the account approval inside it and four route handlers " +
      "against an in-memory Firestore and a mail door that records; its graph reaches the three " +
      "`.tsx` templates, and what was handed to the door is rendered and read",
  ],
  [
    "applications-editor-routes.test.mjs",
    "executes the six route files under src/app/api/admissions/forms against an in-memory " +
      "Firestore as every kind of caller, with the real access predicates, the real roles " +
      "writer and the real eligibility bar underneath, because who may edit a form and when " +
      "its questions lock are decided by the code that runs",
  ],
  [
    "applications-editor-rules.test.mjs",
    "executes the pure modules under src/lib/applications/editor (the lock, id minting, who " +
      "sees a set, every request body, the three projections) against the autumn form the " +
      "design was drawn for, because the sentences and the field lists are only right if " +
      "running them says so",
  ],
  [
    "applications-freed-places-person.test.mjs",
    "executes the standing, the replies, every count of places, the account approval and the " +
      "record kept at settling for a freed place, and renders the person's own page " +
      "(StatusPage.tsx) to HTML, because whether a freed place reads as decision day's " +
      "invitation is decided by the code that draws it",
  ],
  [
    "applications-handover-member-area.test.mjs",
    "executes the member area's own route and the gate every page under /learn/[runId] asks, " +
      "for somebody an admin's hand-over put on a course run, and renders the run card (.tsx) " +
      "to HTML, because that the hand-over is announced as nothing, and that the first thing " +
      "the person is shown is their group, are only true if the route and the card say so",
  ],
  [
    "course-hub-publish-facilitating-email.test.mjs",
    "it composes the facilitators' email from its seed copy for every combination of what a group " +
      "can lack, and reads the words around Publish, because which sentences go and which tokens " +
      "are filled is only real when the composer runs. Only `server-only` is stubbed",
  ],
  [
    "course-hub-attendance.test.mjs",
    "renders a programme's Attendance tab and its layout (.tsx server components) and the grid itself to HTML as " +
      "every kind of caller, and runs the CSV route, against a stored term in its third week, because who is a row, " +
      "the marks, the counts and the line under the programme's name are decided by the pages as they run",
  ],
  [
    "course-hub-overview.test.mjs",
    "renders a programme's Overview tab (.tsx server component) and its tabs to HTML as every kind of caller, and " +
      "runs the Remind route and the register reminder job, whose graph reaches the reminder's email template, " +
      "because what needs attention and who is emailed are decided by the page, the route and the job as they run",
  ],
  [
    "course-hub-progress-page.test.mjs",
    "loads the progress page's own module (ProgressBody.tsx, a client component) and runs its count of each " +
      "week against the overview route's own answer, because whether a week written as blocks counts This " +
      "week's tasks, and a week written before them counts as it did, is decided by the page's code as it " +
      "runs. Next's link, the browser's data hooks and database, the motion wrapper and the stylesheets are stubbed",
  ],
  [
    "course-hub-lead-pages.test.mjs",
    "renders a programme's Groups tab (People in groups, Facilitators) and Attendance tab (.tsx server components), the " +
      "registers view and the allocation board itself to HTML, as every kind of caller, against a stored term, because " +
      "who is handed the board, the run editor's link and the run's groups is decided by the pages as they run",
  ],
  [
    "applications-handover-older-way-in.test.mjs",
    "executes the older per-run apply route and renders its page (a .tsx server component) to " +
      "HTML for a run a programme on the application form names, because whether that run " +
      "takes an application is decided by reading the forms when the request arrives, and the " +
      "route reaches the course email templates through the mail door it stubs",
  ],
  [
    "course-hub-groups-go-out-day.test.mjs",
    "renders the Groups tab's All groups view and the programme's head (.tsx server components) to " +
      "HTML for the lead, an admin and a reviewer, because whether the day groups go out is set where " +
      "the run's groups are set up, and said in the head while it is ahead, is only right if the pages say so",
  ],
  [
    "course-hub-week-one-before-groups.test.mjs",
    "renders the run's layout, its week page, its home and its progress page (.tsx server components) " +
      "as somebody holding a place before groups go out, because that week 1 opens to them and nothing " +
      "else of the run does is decided by the pages as they run",
  ],
  [
    "course-register-correction-pages.test.mjs",
    "renders the Requests page, one request's page and a group's Attendance tab (.tsx client components) for an " +
      "admin, a lead and the person who asked, because who is offered Approve and Decline, and whether the " +
      "facilitators' row is drawn, are decided by the pages as they render",
  ],
  [
    "course-hub-when-free.test.mjs",
    "renders the application page (a .tsx server component) and its When you're free card for somebody " +
      "holding a place and for somebody told their group, because whether the card is drawn, and what it " +
      "says, is decided by the page as it runs",
  ],
  [
    "course-hub-group-published-pages.test.mjs",
    "renders the facilitator's Home, the group page's roster, the run home's panel, the " +
      "register, the review queue and the two group composers (.tsx) to HTML with their data " +
      "hooks stood in, because what a facilitator reads before the people in their group have " +
      "been told it is only right if each of those pages says so",
  ],
  [
    "applications-handover-panel.test.mjs",
    "renders a programme's Settings tab (a .tsx server component) for an admin, for the " +
      "programme's lead and for a reviewer, against a database that records its reads, " +
      "because whether the \"Course run\" panel is drawn, and whether anything was read to " +
      "draw it, is decided by the page as it runs",
  ],
  [
    "applications-journey-in-term.test.mjs",
    "executes the contract's term arithmetic beside every builder and loader that counts with " +
      "it (the review list, the decision-day plan, the two editor loaders) on one stored term, " +
      "to prove a place given back is free on all of them at once; `../staffRepo` is stubbed " +
      "so the two loaders are handed this file's applications with no database",
  ],
  [
    "applications-journey.test.mjs",
    "executes every route handler under src/app/api/admissions/forms and the member-record " +
      "writer against one in-memory store, as one term from an empty form to a settled one, " +
      "because a disagreement between two parts of the application system exists only when " +
      "both run on the same documents; the mail door is stubbed to record and the email " +
      "templates behind it are compiled for real. Its last chapter also executes the course " +
      "routes a hand-over feeds (the older apply route, the allocation board, a placement and " +
      "the member area), on the same documents",
  ],
  [
    "course-hub-stage-one-journey.test.mjs",
    "executes every route handler stage one of the course hub crosses (decision day, naming a run, " +
      "the hand-over, the allocation board, a placement, Publish and its test, Remove, the run's own " +
      "decide, freed places and their test, the member area, a group's roster and register) and the " +
      "loaders behind the Groups tab, the freed-places page and the run gate, as one term on one " +
      "in-memory store, and renders the person's own application page (.tsx) to HTML, because a seam " +
      "between two of those pieces shows only when both run on the same documents; the mail door " +
      "records, and the email templates behind it are compiled for real",
  ],
  [
    "course-hub-stage-two-journey.test.mjs",
    "executes every route handler stage two of the course hub crosses (updates and their emails, Publish and its test " +
      "pressed by a programme's lead, a group's facilitators, Remove, the run's own decide, the registers and their " +
      "finishing, Remind, the attendance CSV, pitching week's three routes, the member area and the unsubscribe page) and " +
      "draws the lead's Messages, Attendance and Overview tabs, a facilitator's group page and the pitches list (.tsx " +
      "server components), and the member's Updates and the pitching page, as one term on one in-memory store, because a " +
      "seam between two of those pieces shows only when both run on the same documents; the mail door records, and the " +
      "email templates behind it are compiled for real",
  ],
  [
    "course-hub-stage-three-journey.test.mjs",
    "executes every route handler leaving a placed run and who finished cross (the leave and its email, Remove, the " +
      "registers and their finishing, Change a session, Remind, the attendance CSV, the rule and the switch for who " +
      "finished, the exercises sent, the member area, the run's status and its destroy with its manifest) and draws the " +
      "programme's head and its Overview, Attendance and Settings tabs, the run's page, the leaving confirmation, the notes " +
      "and the reading list (.tsx server components), and the member's run home, card, programmes list and Home line, as " +
      "one term on one in-memory store, because a seam between two of those pieces shows only when both run on the same " +
      "documents; the mail door records, and the email templates behind it are compiled for real",
  ],
  [
    "applications-own-application.test.mjs",
    "executes the pooled applicants, decision day, test email and decision handlers for an " +
      "admin who has applied, beside what a second admin is sent, against an in-memory term, " +
      "because whether a page lists or counts the viewer's own application, and whether the " +
      "send still tells them, are decided by the code that runs",
  ],
  [
    "applications-public-term.test.mjs",
    "executes the lookup a public page asks what a visitor may be told about this term, against a " +
      "database that records its queries, and renders the three components a page draws the term " +
      "with (all .tsx) to HTML, because the stage, what leaves for a visitor's page and the words " +
      "and dates printed for each stage are decided by the code that runs",
  ],
  [
    "reskin-programme-pages.test.mjs",
    "executes the words of the programme pages' closing band and renders a course's call to action " +
      "(a .tsx client component) to HTML from the same dates, because whether the two say the same " +
      "thing is decided by the code that runs; it also runs the helpers that word a chip and split " +
      "an authored paragraph",
  ],
  [
    "applications-rank-question.test.mjs",
    "executes the checks, the draft clean-up and the editor's reader over every type a question " +
      "can have, drives the applicant's, the editor's and the review screen's handlers with a " +
      "ranking question against one in-memory term, and renders the form's ranking control and " +
      "the review screen's answer, which are .tsx and need the JSX option this loader sets, " +
      "because what a ranking is, and that it is never scored, is decided by the code that runs",
  ],
  [
    "applications-readable-before-answering.test.mjs",
    "executes the decision route and the route that decides several at once as a programme's " +
      "lead, against an in-memory term, for every way an application can be one she may not " +
      "read, because whether an answer names somebody or says where their application stands " +
      "is decided by the writer that runs",
  ],
  [
    "applications-review-routes.test.mjs",
    "executes the review loaders, builders and writers under src/lib/applications/review with " +
      "access.ts and the real eligibility bar underneath, against an in-memory Firestore, " +
      "because who is sent which score, and whether a decision touches an applicant's own " +
      "document, are decided by the code that runs",
  ],
  [
    "applications-review-views.test.mjs",
    "executes the pure halves of the review screens (the availability picture and its lines " +
      "of words, the line under a name, the list's filters and sorts, the queue), because " +
      "each is worked out from stored data and only running it shows the words match",
  ],
  [
    "applications-roles-in-transaction.test.mjs",
    "executes the route that names a programme's lead and reviewers against an in-memory " +
      "store whose documents change before the transaction opens and while it runs, because " +
      "whether a refusal is decided from what the transaction read is only shown by running it",
  ],
  [
    "applications-set-for-everybody.test.mjs",
    "executes the editor's, the applicant's and the review screen's handlers against one " +
      "in-memory term with a set asked of everybody, and the pure rules that say who is asked " +
      "it and where, because whether somebody is asked it once, and who then reads the answer, " +
      "is decided by the code that runs",
  ],
  [
    "applications-set-line-for-applicants.test.mjs",
    "executes the editor's, the applicant's and the review screen's handlers against one " +
      "in-memory term whose sets carry both a note for admins and a line for applicants, and " +
      "renders the component that draws the line, which is .tsx and needs the JSX option this " +
      "loader sets, because which of a set's two lines an applicant is sent is decided by the " +
      "code that runs",
  ],
  [
    "applications-su-membership-answer.test.mjs",
    "executes the decision-day, pooled applicants and review handlers as two admins, a lead, a " +
      "reviewer and people with no role, and the applicant's own read and form (a .tsx server " +
      "component) with the real view-as module reading a cookie the test sets, against an " +
      "in-memory term in which each person gave an answer, because which payloads carry " +
      "somebody's answer about SU membership, and for whom, is decided by the code that runs",
  ],
  [
    "applications-versions.test.mjs",
    "executes the rules for what a send keeps of the application it replaces " +
      "(src/lib/applications/versions/kept.ts), then the review loaders and builders, the " +
      "applicant's projections, the status page's read and the member record's builder " +
      "against one in-memory store, because who is sent an earlier version of an application, " +
      "and who is not, is decided by the code that runs",
  ],
  [
    "applications-view-as-own-application.test.mjs",
    "executes the applicant's two GET handlers with the real view-as module reading a cookie " +
      "the test sets, and renders the form's screen, the page for one application, the list and " +
      "the dashboard (all .tsx server components) to HTML for a member and for an admin viewing " +
      "as that member, against a database that records its reads, because whether anything of " +
      "an application is read or drawn in a view-as session is decided by the code that runs",
  ],
  [
    "applications-wave-e1-lifecycle.test.mjs",
    "executes the three pure modules under src/lib/applications/lifecycle (the readiness " +
      "list, the moves a form may make, and what the term page is handed), because each " +
      "sentence an admin is shown is built from stored dates and only running it shows the words",
  ],
  [
    "applications-wave-e1-open-form.test.mjs",
    "executes the lookup a public page asks which application form is open, against a " +
      "database that records its queries, because what leaves it for a visitor's page and " +
      "the shape of its one read are decided by the code that runs",
  ],
  [
    "applications-wave-e1-status-route.test.mjs",
    "executes the form status route and the transaction behind it with access.ts and the " +
      "readiness list underneath, against an in-memory Firestore, because whether an unready " +
      "form opens, and what a move writes, are decided by the code that runs",
  ],
  [
    "applications-wave-e1-term-home.test.mjs",
    "executes the term page's numbers beside the loaders of the two screens they link to " +
      "(the programme's list and the pooled applicants), on one stored term, because a " +
      "button that says 23 is only right if the list behind it walks 23",
  ],
  [
    "applications-wave-e2b-closed-on.test.mjs",
    "executes closedOnLabel in src/features/applications/apply/closedOn.ts, the one rule both of the " +
      "applicant's pages ask before printing the day a form closed, against a form closed by hand before " +
      "its time and one closed by the clock, because the sentence was untrue for eleven days of a term " +
      "and only running the rule shows which day it prints",
  ],
  [
    "applications-wave-e2b-email-text.test.mjs",
    "renders the three decision-day templates through the real renderer, .tsx graph and all, and holds " +
      "every address in the plain-text part to be followed by white space, because the join between two " +
      "buttons is made by the renderer and can only be seen in what it returns",
  ],
  [
    "applications-wave-e2b-review.test.mjs",
    "executes filterRows in src/features/applications/review/listModel.ts against rows that have " +
      "withdrawn from every standing, because which tab a withdrawn applicant is listed under is decided " +
      "by that function and nowhere else",
  ],
  [
    "applications-wave-f-replies.test.mjs",
    "executes the standing and reply rules (src/lib/applications/status/standing.ts, replies.ts, " +
      "view.ts) for every state of an application against every reply, and the contract's own " +
      "tallyTerm and freePlaces over a term, because what a reply does and whether a place " +
      "comes free are decided by the code that runs",
  ],
  [
    "applications-wave-f-reply-route.test.mjs",
    "executes the applicant's reply handler with the real gate, rate limiter and application " +
      "modules against an in-memory Firestore, because the reply, the status and the counters " +
      "are one transaction and only running it shows what was written and what was not",
  ],
  [
    "applications-wave-f-status.test.mjs",
    "executes the status view (src/lib/applications/status/view.ts) over the sample term and " +
      "the page's read (load.ts) against an in-memory Firestore holding somebody else's " +
      "application, a decision and a review, because only running them shows no result is " +
      "said early and no other document is read",
  ],
  [
    "applications-wave-g-approve.test.mjs",
    "executes the one function that approves a waiting account against an in-memory Firestore, " +
      "as every kind of account and in every kind of approver's name, because it changes a role " +
      "and what matters is what is written and what is left alone",
  ],
  [
    "applications-wave-g-reminders.test.mjs",
    "executes the invitation reminder job, its rule and its words against an in-memory " +
      "Firestore and a mail door that records; its graph reaches the invitation `.tsx` " +
      "template, and what was handed to the door is rendered and read",
  ],
  [
    "applications-wave-h-joined.test.mjs",
    "executes src/lib/applications/access.ts, decisions.ts and the review loaders against one stored " +
      "term in which an invitation stands every way it can, as every kind of account, because who " +
      "may read somebody invited is decided by the code that runs",
  ],
  [
    "applications-wave-h-list-words.test.mjs",
    "executes src/lib/applications/status/words.ts for every way an application can stand, because " +
      "the list of somebody's applications and their own page have to say the same words",
  ],
  [
    "applications-wave-h-places.test.mjs",
    "executes src/lib/applications/decisions.ts and every caller of its arithmetic over one stored " +
      "term in which every kind of reply has been made, because each screen has to count the same place",
  ],
  [
    "applications-place-confirmations.test.mjs",
    "executes the rule of who is reminded to confirm a place, the emails that say the day, the job " +
      "that sends, and the People tab after the day, because each is decided by the code that runs",
  ],
  [
    "applications-intake-match.test.mjs",
    "executes the pure draft of who goes where, because the order a programme keeps people in and " +
      "who is turned away to their next choice are decided by the code that runs",
  ],
  [
    "applications-intake-plan.test.mjs",
    "executes the intake routes and the rules that keep or drop Claude's advice, because who is " +
      "refused, what Claude is sent and which decisions Apply would make are decided by the code that runs",
  ],
  [
    "applications-invite-notes.test.mjs",
    "executes the note routes, the words of the invitation and the send's own composer, because who " +
      "may save or draft a note, what Claude is sent and which words reach an email are decided by the code that runs",
  ],
  [
    "applications-arrange-advice.test.mjs",
    "executes the pure advice module, whose imports reach the arrangement plan, because what " +
      "Claude is told and which of its suggestions are kept are decided by the code that runs",
  ],
  [
    "applications-arrange-changes.test.mjs",
    "executes the pure differences Circles' Apply sends and the board's words for the allocate route's " +
      "refusals, because which groups, places and facilitators a press sends, and that no refusal reaches " +
      "a screen as a bare code, are decided by the code that runs",
  ],
  [
    "applications-arrange-options.test.mjs",
    "executes the arrangement route before decision day, because who is refused, whose application is " +
      "left out of a preview, what Claude is sent and that nothing is written are decided by the code that runs",
  ],
  [
    "applications-arrange-plan.test.mjs",
    "executes the pure arrangement plan, because who is seated where and why somebody is left " +
      "for a person are decided by the code that runs, not by a reading of its source",
  ],
  [
    "applications-assessment.test.mjs",
    "executes the assessment routes and the marks route with the real gate, access.ts, the review " +
      "loaders and the Pangram client against an in-memory Firestore and a faked fetch, because who " +
      "is refused before anything is sent, and that no name leaves or is kept, are decided by the code that runs",
  ],
  [
    "applications-d2-zeta-access-requirements.test.mjs",
    "executes the applicant's two access-requirements handlers and the admin's one, with the " +
      "real gate, rate limiter, access.ts and application modules, against an in-memory " +
      "Firestore, because who is refused before anything is read and what an open writes to " +
      "the log are decided by the code that runs",
  ],
  [
    "applications-d2-zeta-access-requirements-boundary.test.mjs",
    "executes the review loaders for an admin, a lead and a reviewer over a term in which " +
      "two people wrote in the access-requirements box, because only running them shows the " +
      "collection is never addressed and the words are in no payload",
  ],
  [
    "applications-d2-zeta-access-requirements-deletion.test.mjs",
    "executes the applicant's writer, then the round destroy and the account cascade over " +
      "what it wrote, because that an answer leaves in its application's own batch is a " +
      "claim about a commit and only a run can show one",
  ],
  [
    "applications-d2-zeta-audit-names.test.mjs",
    "executes every writer of an application audit line (a decision, several at once, a " +
      "revoked acceptance, a pooled outcome, the send's sentence) against a term whose " +
      "applicants have names no other string contains, because whether a row names somebody " +
      "is decided by what the writer is handed when it runs",
  ],
  [
    "applications-wave-h-small.test.mjs",
    "executes src/lib/applications/lifecycle/status.ts against a form in every stage, because the " +
      "term page and the route that adds a programme have to stop on the same answer",
  ],
  [
    "applications-linked-text.test.mjs",
    "executes the function that says which parts of an author's line are links against a table " +
      "of hostile input, and renders the component that draws them and the form's own question " +
      "step over the same table, which are .tsx and need the JSX option this loader sets, " +
      "because what becomes an address somebody can press is decided by the code that runs",
  ],
  [
    "applications-own-keys.test.mjs",
    "executes every exported function of every module under src/lib/applications against " +
      "each name Object.prototype carries, with the real eligibility bar and the real roles " +
      "writer underneath, because whether such a name reads as a programme is decided by how " +
      "each function reads its map, and only running each one shows it",
  ],
  [
    "applications-next-term.test.mjs",
    "executes the Next term page's builder, its loader with the real readers of notes and ratings " +
      "beneath it, and the term page's builder against an in-memory term, and draws the page (.tsx " +
      "server and client components) as an admin, a lead on the form and somebody with no role, " +
      "because what counts, who is a row and what each person is shown are decided by the code that runs",
  ],
  [
    "applications-model.test.mjs",
    "executes every pure module under src/lib/applications (reading, steps, send validation, " +
      "scoring, placement, the decision-day tallies) against a small term and against the " +
      "full one the design was drawn for, because each rule there is arithmetic and only " +
      "running it shows the counts add up",
  ],
  [
    "availability-usual-right.test.mjs",
    "executes the real route, library and model for a person's own \"Yes, this is right\" on their usual week, " +
      "against an in-memory Admin SDK, so the gate, the transaction that refuses a week moved since the page was " +
      "drawn, the one write of week, campuses and mark, and the reading that lapses the mark are the shipping ones",
  ],
  [
    "availability-usual-week.test.mjs",
    "executes the real routes, library and staff reader for a person's usual week and week-by-week changes, " +
      "against an in-memory Admin SDK, so the gate, the codec, the week arithmetic and the paintedWeekOf " +
      "reading it hands the week to are the shipping ones, and builds the page's save bodies with the page's own " +
      "pure helper so what it sends is what the routes are run with",
  ],
  [
    "authority-at-use.test.mjs",
    "executes the real bar registry from src/lib/firebase/eligibility.ts against every persona, " +
      "plus `isEligibleAdmissionsReviewer` and `canCirculateWorksheet` from the users module and " +
      "the two admissions access modules, because the whole point is that the bar a gate applies " +
      "is the one its appointment applied",
  ],
  [
    "deadlines-enforced.test.mjs",
    "executes the real release boundary from src/lib/admissions/stageRelease.ts, the draft " +
      "save and the applicant projection from applyRoutes.ts, and the later-stage submit " +
      "route itself either side of a stage's own deadline, because a deadline is enforced " +
      "by the write it bounds, and only the shipping route can show that",
  ],
  [
    "send-recipient-scope.test.mjs",
    "executes src/lib/tasks/recipientScope.ts and the three task send routes that use it, " +
      "because what matters is who a real run of the handler addresses and not which " +
      "line it contains",
  ],
  [
    "api-addressable-ids.test.mjs",
    "runs the real `isAddressableId` and `hasEncodedPathSeparator` from src/lib/addressableId.ts, " +
      "the chokepoint the proxy applies to every /api path",
  ],
  [
    "ts-loader.test.mjs",
    "the loader's own suite: it proves the JSX class is closed and walks the tree below",
  ],
  [
    "worksheet-routes.test.mjs",
    "the circulation routes reach `notify.ts` and the four `.tsx` templates behind it; all four " +
      "were stubbed, two of them for no reason but the missing JSX option, and the messages this " +
      "file sends are now asserted as rendered HTML",
  ],
  [
    "worksheet-review-routes.test.mjs",
    "the other half of the same tree, through the same `notify.ts` and the same four templates; " +
      "the no-feedback-in-the-email promise is now checked against the rendered message",
  ],
  [
    "worksheet-destroy.test.mjs",
    "the destroy and delete routes over the same worksheet tree, loading the cascade engine and " +
      "the shared audit module for real; the routes it loads import `access.ts` beside every " +
      "sibling that reaches `notify.ts` and its four templates",
  ],
  [
    "worksheet-aggregate.test.mjs",
    "the third suite over the same tree, sharing the other two's fake store; nothing it loads " +
      "reaches a `.tsx` yet, and every route beside the three it loads imports `notify.ts`",
  ],
  [
    "worksheet-due-reminders.test.mjs",
    "it loads `registry.ts` for `policyFor`, and the registry imports every job by value, so every " +
      "job's send path is in its graph; its comments named the missing JSX option as a reason to " +
      "stub two of those doors, and now only the transport is",
  ],
  [
    "task-email-routes.test.mjs",
    "the five task email routes, executed: each one imports one of the four task `.tsx` " +
      "templates by alias and every one of those imports `./EmailChrome` relatively, which is " +
      "the two-level JSX graph a hand-copied loader dies on",
  ],
  [
    "event-check-ins.test.mjs",
    "the account deletion cascade executed over check-in records with the cascade store, beside " +
      "the check-in world's loader: the cascade's graph needs `CASCADE_FIRESTORE_STUB` rather " +
      "than the world's store, and the shared loader is the rule for a new suite either way",
  ],
  [
    "event-self-check-in.test.mjs",
    "the RSVP email sender executed to read the check-in link it puts in a confirmation, with " +
      "the real token module and the mail door recorded; its graph is not the check-in " +
      "world's, so it gets a loader of its own, and the shared loader is the rule either way",
  ],
  [
    "event-editor-unsaved-edits.test.mjs",
    "it executes the two functions in `src/features/events/editorSync.ts` that decide, one field " +
      "at a time, whether the event editor keeps what somebody has typed when the event changes " +
      "underneath it; a copy of that comparison would prove nothing about what the editor does, " +
      "and the module imports nothing, so nothing is stubbed",
  ],
  [
    "event-location-disclosure.test.mjs",
    "the RSVP, approve, cancel, broadcast and update routes executed with `sendRsvpEmail` and " +
      "the two event `.tsx` templates loaded for real, because what it asserts is the rendered " +
      "HTML a recipient sees and not the line a route passed",
  ],
  [
    "events-ics.test.mjs",
    "it executes the calendar builders in `src/lib/events/ics.ts` for real: the file leaves the " +
      "site and is read by software nobody here controls, so a copy of the URL arithmetic would " +
      "prove nothing about what a phone receives; the module has no imports, so nothing is stubbed",
  ],
  [
    "events-when.test.mjs",
    "it executes `src/features/events/eventWhen.ts` for real under a process zone far from " +
      "London: the words the public events pages print for a time, a date and the places left " +
      "are built there from `formatSiteDate`, and a copy of that arithmetic would prove nothing " +
      "about what a deployed page says; its graph is that module and `siteTime.ts`, so nothing " +
      "is stubbed",
  ],
  [
    "e2e-emulators-seed-shapes.test.mjs",
    "it passes the documents the emulator browser suite's seed writes directly through the site's own " +
      "readers (the term, its question sets, the intake side documents, courses, runs, people and Autumn's " +
      "combined form), which import `server-only` and the Firestore helpers; a copy of those readers would " +
      "prove nothing about what the site reads back",
  ],
  [
    "firebase-emulator-wiring.test.mjs",
    "it executes `src/lib/firebase/emulatorWiring.ts` for real with and without each of its two " +
      "conditions: the rule that keeps the browser's Firebase client off the real services is " +
      "arithmetic on strings, and a copy of it would prove nothing about the shipped file; the " +
      "module has no imports, so nothing is stubbed",
  ],
  [
    "event-rsvp-identity.test.mjs",
    "the RSVP route executed as a guest, a member, a pending and a rejected account; its graph " +
      "reaches `sendRsvpEmail` by alias, stubbed here because the rendering is the sibling " +
      "suite's subject, and the shared loader is the rule for a new suite either way",
  ],
  [
    "event-signup-name.test.mjs",
    "the RSVP route executed with the REAL session reader, so the name a row stores is the one " +
      "rule's for each kind of account, and the sign-up form rendered to markup: a `.tsx` graph " +
      "of shared components with every stylesheet stubbed, which is what the shared loader's " +
      "JSX option exists for",
  ],
  [
    "event-send-counts.test.mjs",
    "the publish route's count, the broadcast preview and the announcement's audience executed " +
      "together in one graph, with the event `.tsx` templates the sends would render compiled " +
      "for real, so the counts are proved against the sends they describe rather than a copy",
  ],
  [
    "event-visibility-readers.test.mjs",
    "the one reader of who an event is for (`src/lib/events/reach.ts`) executed, and the events " +
      "normaliser beside it: `reach.ts` imports the event permission checks from the users " +
      "module, so the normaliser's graph reaches past a single file",
  ],
  [
    "scheduler-markers.test.mjs",
    "same shape: `registry.ts` is loaded for the caps and windows and drags every job's graph in " +
      "with it, and the stub comments said so in as many words",
  ],
  [
    "admissions-reminders.test.mjs",
    "same again, plus the admissions job it actually runs; un-stubbing any one of those doors to " +
      "assert on what a job sends used to fail the file with a SyntaxError instead",
  ],
  [
    "admissions-stage-release.test.mjs",
    "it loads `admissionEmails.ts` FOR REAL for the token contract, so all six admissions " +
      "templates are compiled here; they were the eight `return null` stubs this change deleted",
  ],
  [
    "email-audience.test.mjs",
    "it executes `send.ts` in-process to prove a recipient outside this copy of the site's " +
      "audience never reaches the transport and is logged as held, under a table of " +
      "environments; the transport, the renderer and the Admin SDK door are its only stubs",
  ],
  [
    "email-senders.test.mjs",
    "it executes `send.ts` in-process to prove the From line and the `emailSends` row carry the " +
      "address the two-sender rule picks, for both senders and the fallback, and executes the two " +
      "newsletter routes to prove each hands the newsletter's sender to every message; the " +
      "transport, the renderer, the Admin SDK door, the session and the push leg are its stubs, " +
      "and the routes import `NewsletterEmail`, a `.tsx`, which only the shared loader can read",
  ],
  [
    "email-suppression-chokepoint.test.mjs",
    "it executes `send.ts` in-process to prove a suppressed recipient never reaches the " +
      "transport and is logged as held; the transport, the renderer and the Admin SDK door are " +
      "its only stubs, so any template a caller renders compiles for real",
  ],
  [
    "reminder-slots.test.mjs",
    "the shared reminder-slot model and its resolver: `schedule.ts` reaches `schedulerMarkers.ts` " +
      "and the suite also loads the admissions adapter to prove the two features resolve through " +
      "one piece of arithmetic, so it is a multi-module graph rather than one leaf file",
  ],
  [
    "pin-met-sessions.test.mjs",
    "it holds the plain-JavaScript planner behind `scripts/pin-met-sessions.mjs` to the site's own resolver, so its " +
      "graph is `sessions.ts` with the calendar, the group and run normalisers and `courseAttendance.ts` beside it; " +
      "`server-only` is its only stub, because a dating checked against a copy of the resolver would prove nothing",
  ],
  [
    "account-deletion-worksheets.test.mjs",
    "it executes the whole account cascade to prove what that cascade KEEPS, so its graph is " +
      "`accountDeletion.ts` plus every collection helper it imports, `memberRecords.ts` among " +
      "them; the Admin SDK is its only stub, because a retention proved against a copy of the " +
      "sweep would say nothing about the sweep that ships",
  ],
  [
    "notice-lane.test.mjs",
    "the notice lane's marker is a `.tsx` component that `sendNotice` builds and a template " +
      "renders as a slot, so the suite's graph reaches three email templates and the real " +
      "`@react-email/render`: what the recipient actually sees is the property under test, and a " +
      "loader that could not read JSX would have to stub away the very thing being asserted",
  ],
  [
    "event-announcements-job.test.mjs",
    "the queued announcement job, executed: its graph is the audience resolver, the real " +
      "`EventAnnouncementEmail` behind it, the marker layer and `registry.ts`, which drags every " +
      "other job in with it; the two transports and the junction read are its doors, so the " +
      "audience arithmetic under test is the shipping arithmetic",
  ],
  [
    "names-rule.test.mjs",
    "it runs the staff screens' name loader, which reads seats through the enrolment, run and " +
      "group normalisers, and the course screens' name helper, whose module reads the application " +
      "forms: neither graph is one module, and the rule under test has to be the shipping rule",
  ],
  [
    "newsletter-push.test.mjs",
    "the newsletter send route is the module under test and it imports `NewsletterEmail`, a " +
      "`.tsx` that imports the rest of the template tree, so the route cannot be executed at " +
      "all by a loader that cannot read JSX; the graph behind it reaches the real push " +
      "pipeline and the real preference read, which are what the suite measures",
  ],
  [
    "member-records.test.mjs",
    "`memberRecords.ts` derives an entry from the round, application and review types, so its " +
      "graph is four admissions modules deep; the Admin SDK is its only stub, because the " +
      "arithmetic under test has to be the shipping arithmetic and not a copy of it",
  ],
  [
    "menu-courses.test.mjs",
    "executes src/layout/appNav.ts and the participant's course reader with nothing stubbed, because " +
      "which sections and entries each reader is drawn, and which starts open, are decided by those " +
      "functions; the intakes under Courses run through the real menu route and the Review tab's own " +
      "reader on the handover world, with only the session and the Admin SDK handle faked",
  ],
  [
    "admin-one-shot-list-latest-read.test.mjs",
    "it runs `latestOnly.ts`, the gate the admin one-shot list reads through, which is a `.ts` " +
      "module with no imports: the gate under test has to be the shipping one and not a copy of it",
  ],
  [
    "admissions-destroy.test.mjs",
    "it runs the round destroy end to end, so its graph is the cascade, the member-record sweep, " +
      "`memberRecords.ts`, the audit module and three route handlers at once; the promise under " +
      "test is an ORDER of writes across those modules, which only the shipping modules can hold",
  ],
  [
    "subscriptions-consent.test.mjs",
    "it executes `subscriptions.ts` (the re-subscribe gate and the confirm flow) and the public " +
      "subscribe route for the anonymous-response contract; the route imports the two subscription " +
      "email templates, so a loader that could not read JSX would fail the file before a test ran",
  ],
  [
    "uni-email-ownership.test.mjs",
    "it executes `confirmUniEmailVerification.ts` against a fake Firestore to prove the confirming " +
      "caller must be the token's own account; the helper reaches `signedTokens` and the ownership " +
      "helper, both stubbed, and the shared loader is what compiles the TypeScript in-process",
  ],
  [
    "programme-crest.test.mjs",
    "it renders src/components/ProgrammeCrest.tsx in every theme on both sides of its cut and " +
      "compares the drawing with a digest of the handoff and with the 32 files it shipped with, " +
      "because what a crest looks like is decided by the JSX that runs; nothing is stubbed, the " +
      "graph is the component and its keys",
  ],
  [
    "programme-crest-settings.test.mjs",
    "it drives the course crest route and the programme settings route as every caller, and the " +
      "crest loaders against an in-memory store, with the session, the Admin SDK handle and the " +
      "view-as guard stubbed, because who may set a crest and which one is read back are decided " +
      "by the handlers and readers that run",
  ],
  [
    "public-numbers-last-term.test.mjs",
    "it renders the public course page on the server with the real public numbers fetcher reading an " +
      "in-memory store and the page's other lookups handed in, because what the Last term block shows, " +
      "and that nothing else of the published record reaches the HTML, is decided by the fetcher's " +
      "projection and the page that run",
  ],
  [
    "programme-crest-public-pages.test.mjs",
    "it renders the public course page, /courses, /incubator and the application form's rank " +
      "step on the server with the term and catalogue handed in and the real crest loader behind " +
      "an in-memory store, because which crest each placement draws is decided by the pages' own " +
      "JSX and the resolver they call",
  ],
  [
    "course-public-page-older-drawing.test.mjs",
    "it renders the public course page (.tsx) on the server for a course no intake of a term of its own names, " +
      "every part of its page typed and its kept reads handed in, and compares what the older drawing draws with a " +
      "frozen render, because a change to the other drawing must never reach it",
  ],
  [
    "profile-study-changes.test.mjs",
    "it executes the function that builds the profile's save of a member's degree and graduation " +
      "(src/features/profile/studyChange.ts), the users normaliser and the words the admin's page " +
      "uses for the entries, because what is written in each case and what an admin then reads " +
      "are decided by the code that runs; nothing is stubbed, the graph is four pure modules",
  ],
  [
    "server-date-formatting.test.mjs",
    "it executes `siteTime.ts` and `formatEventWhen` under a process zone that is not London, " +
      "because the promise is what the shipping formatter prints on a UTC container and a copy " +
      "of the formatter would prove nothing; nothing is stubbed, the graph is two pure modules",
  ],
  [
    "source-numbering.test.mjs",
    "it executes the real minting, reordering and validation from " +
      "src/lib/firestore/sourceSheets.ts, because a source number is printed on paper and a " +
      "copy of the counter in the test would prove nothing about the one that ships; the graph " +
      "reaches courses.ts for the shared link validator, so nothing is stubbed",
  ],
  [
    "run-destroy-intake-blocker.test.mjs",
    "it executes the shipping run-destroy blockers against a stand-in for the terms collection, because the promise is the " +
      "sentence and the query the engine really makes; only `server-only` is stubbed",
  ],
  [
    "stored-room-in-messages.test.mjs",
    "it executes the words of the emails written from a group's stored room (the cover emails, a new " +
      "regular time's and a room's notice) with a room that holds a link, because the promise is what " +
      "those shipping functions print and a copy would prove nothing; only `server-only` is stubbed, " +
      "and the graph is pure word modules",
  ],
  [
    "links-page-content.test.mjs",
    "it executes the /links fetcher, because the promise is that the page most printed codes land on " +
      "cannot be emptied or have a hostile address put on it by whatever is stored, and only running " +
      "the shipping fetcher over missing, damaged and hostile documents shows that; `server-only` and " +
      "the Admin SDK handle are stubbed so the document comes from the test, and nothing else is",
  ],
  [
    "link-stats.test.mjs",
    "it executes the dashboard's arithmetic, because the ways its numbers could be wrong are all small " +
      "(a person counted once per channel, a day lost to a clock change, a gap closed up in a chart) " +
      "and only running `linkStats.ts` on rows shaped like the real ones shows any of them; nothing is stubbed",
  ],
  [
    "tracked-links.test.mjs",
    "it executes the short-link route, because the promise is that every printed code answers with " +
      "the exact status and Location production sent before the route existed, and only the shipping " +
      "route can show that; `server-only` and the Admin SDK handle are stubbed so the read comes from a " +
      "fake database the test controls, including one that refuses to answer, and nothing else is",
  ],
  [
    "printed-code-landing-pages.test.mjs",
    "it reads `printedLinks.ts` for the destinations the printed codes really have, so a code pointed " +
      "at a new kind of page is checked against the landing pages without anybody copying the list " +
      "into the test; nothing is stubbed",
  ],
  [
    "event-no-signup.test.mjs",
    "it executes `normalizeEvent`, because the promise that an event made before the switch existed " +
      "still takes sign-ups is a promise about what the shipping normaliser does with a missing " +
      "field and with values that are nearly true; nothing is stubbed",
  ],
  [
    "signup-schedule.test.mjs",
    "it executes the comparison behind an RSVP email's changed-since-you-signed-up block, because the " +
      "bug was two formatted lines differing when only the formatter had changed, and that can only be " +
      "shown by running the shipping comparison on a label the old formatter wrote; nothing is stubbed",
  ],
  [
    "scan-counting.test.mjs",
    "it executes the scan counter, its route and the beacon's decision, because what a scan writes is " +
      "a privacy promise and only the shipping code can show which fields reach the database; " +
      "`server-only`, `next/server`, the Admin SDK handle and the `FieldValue.increment` sentinel are " +
      "stubbed so the write lands in a fake database the test can read back, and nothing else is",
  ],
  [
    "campaign-attribution.test.mjs",
    "it executes `attribution.ts`, the pure function that turns a visitor-controlled query string " +
      "into a subscription's `source`, because the promise is about what the shipping code lets " +
      "through and a copy of its regular expression would prove nothing; nothing is stubbed",
  ],
  [
    "claude-base-url.test.mjs",
    "it executes `claudeBaseUrl` (src/lib/ai/claude.ts), the rule that keeps the site's Claude key on its way " +
      "to Anthropic or this machine and nowhere else, as a table of addresses honoured and ignored, because " +
      "a copy of the rule would prove nothing about the shipping one; only `server-only` is stubbed",
  ],
  [
    "e2e-fake-claude.test.mjs",
    "it executes each caller the end-to-end harness's fake Claude answers (its real ask, prompt, schema and " +
      "checker) through the real door in src/lib/ai/claude.ts and the real SDK against the fake on loopback, " +
      "because a canned answer the caller's checker drops would otherwise surface only in a browser run; " +
      "only `server-only` is stubbed",
  ],
  [
    "clock-times-printed.test.mjs",
    "it executes `clockWords` and `slotRangeWords` (src/lib/courses/sessionChange/words.ts), the house's " +
      "clock every printed time of day goes through, as a table of stored times and what each prints, " +
      "and `sessionLabelOf` and `sessionLabelWords` (src/lib/courses/outsideTheirTimes.ts), a session's stored " +
      "label and how it prints, because the guard beside it only says where a time is printed and not what " +
      "it says; nothing is stubbed",
  ],
  [
    "course-hub-times-counting.test.mjs",
    "executes the times picture's counting (src/lib/applications/handover/times.ts), the one " +
      "reading of a painted week the allocation board shares (paintedWeek.ts) and the page's " +
      "words, because who is counted at each start time and what the page says about them are " +
      "only right if running them says so",
  ],
  [
    "course-session-cant-make-it.test.mjs",
    "renders the register's grid and the programme page's Can't make it control (.tsx) to HTML with the " +
      "press's and the register's handlers behind them, because what the ticket offers and what the register " +
      "says is decided by the components as they run",
  ],
  [
    "course-session-joining-online.test.mjs",
    "renders the register's grid, the ticket's Joining online beside Can't make it, the facilitators' box, the " +
      "session ticket and the Attendance tab (.tsx) to HTML with the press's, the link's and the register's " +
      "handlers behind them, because what each one offers and says is decided by the components as they run; " +
      "and the facilitators' email (.tsx) the press sends, because its words and its one link are only right if " +
      "rendering it says so",
  ],
  [
    "course-time-question-email.test.mjs",
    "loads the \"Your group\" email's own section (src/lib/courses/timeAnswer/emailSection.ts), whose words " +
      "come through the campus and time-answer word files and the society's contact address in " +
      "src/content/socials.ts, to check where the section goes in a composed email and what it says",
  ],
  [
    "course-hub-times-page.test.mjs",
    "renders a programme's Groups tab (a .tsx server component) and the tabbed layout over it " +
      "as every kind of caller, through the real page gate, against a stored term and #67's " +
      "hand-over, board and reply routes, because who is answered what, what is read before " +
      "that is decided, and what is counted are decided by the page as it runs",
  ],
  [
    "course-week-blocks-markdown.test.mjs",
    "executes the week Markdown reader and writer, the id merge and the paste (src/lib/courses/weekBlocks/) " +
      "on a synthetic week in the fellow guide's own shape and on its copy, because a week copied out and " +
      "pasted back is the same week with the same ids only if running the two says so. Only `server-only` " +
      "is stubbed",
  ],
  [
    "course-week-blocks-compute.test.mjs",
    "executes the week Markdown writer, the paste and the model's reading of a source " +
      "(src/lib/courses/weekBlocks/) on every kind of source given what a notebook needs to run, because a " +
      "week copied out and pasted back is the same week only if running the three says so. Only " +
      "`server-only` is stubbed",
  ],
  [
    "course-week-blocks-model.test.mjs",
    "executes the week-blocks model (model.ts, prose.ts and due.ts in src/lib/courses/weekBlocks/), the " +
      "course and week normalisers and templateWeekFields on a synthetic week holding every kind of block, " +
      "breaking every cap once, because what a stored week reads back as and what stops one being stored " +
      "are decided by the code that runs. Only `server-only` is stubbed",
  ],
  [
    "course-week-task-blocks.test.mjs",
    "executes the week-blocks model, the Markdown writer and reader, the paste, the in-place edit and the readers " +
      "of a week (the public view, history, the editor's counts, what the paste found) on a week holding a Task and " +
      "a Link box, because what keeps both kinds and their ids is decided by the code that runs. Only `server-only` " +
      "is stubbed",
  ],
  [
    "course-week-task-routes.test.mjs",
    "runs the account deletion cascade, a .ts module, over a store holding a person's tasks and link boxes, with " +
      "the Admin SDK's module, the session and the view-as guard stubbed, beside the week page world that runs the " +
      "task and link box routes",
  ],
  [
    "course-week-edit-model.test.mjs",
    "executes the in-place edit of one block (src/lib/courses/weekEdit/model.ts), the comparison of two " +
      "versions of a week and the words a question had when it was answered on the synthetic week holding " +
      "every kind of block, against the week-blocks model and the Markdown reader the paste uses, because " +
      "whether an edit keeps every id and passes the paste's own checks is decided by the code that runs. " +
      "Only `server-only` is stubbed",
  ],
  [
    "course-week-blocks-public.test.mjs",
    "renders the public week page (a .tsx server component), its block view and the week curriculum to " +
      "HTML for a week written as blocks and for one written before them, because what a stranger is shown " +
      "of a week, and that nothing behind sign-in reaches the page, is decided by the page as it runs. The " +
      "fetcher, Next's link and navigation and the stylesheets are stubbed",
  ],
  [
    "course-facilitators-week.test.mjs",
    "it draws the facilitator's group page and the register grid as each reader sees them, through the group page's " +
      "reader, the link writer's route and the attendance route on the sessions world, so the pages' JSX, the server " +
      "readers and the pure plan of a link are loaded together; Next's link and navigation and the stylesheets are stubbed",
  ],
  [
    "course-group-week-work.test.mjs",
    "it renders Remind's email through the real week email template and its notice line, and reads a week's pieces " +
      "through the blocks' own task needs and the one meaning of done, so the template's JSX and the pure modules " +
      "under src/lib/courses are loaded together",
  ],
  [
    "course-groups-by-week.test.mjs",
    "executes the record of which group a place was in from which week: the enrolment normaliser and " +
      "groupForWeek (src/lib/firestore/courseEnrolments.ts) and the helpers made of them " +
      "(src/lib/courses/groupsByWeek.ts) on stored records whole and malformed, because which group a week " +
      "reads, and which record is read at all, is decided by the code that runs. Nothing is stubbed",
  ],
  [
    "course-due-at.test.mjs",
    "executes who is due where (src/lib/courses/dueAt/): the session a place is due at, a session's roster, " +
      "places left and the one line a week, over places the enrolment normaliser reads and sessions the real " +
      "resolver works out, a week with no session included, because who is due where and what a week counts as " +
      "is decided by the code that runs. Nothing is stubbed",
  ],
  [
    "course-due-at-side-by-side.test.mjs",
    "runs the one line a week, the rollup and the mirror's own recompute (src/lib/courses/attendanceMirror.ts, " +
      "against an in-memory store) beside today's arithmetic over every shape a course's registers hold, because " +
      "the figures on a place are what the code that runs writes. Only `server-only` is stubbed",
  ],
  [
    "course-guide-format.test.mjs",
    "executes a programme's Start here and Glossary model, its Markdown reader and writer (src/lib/courses/guide/) " +
      "and the week reader's own reading of text on a synthetic Start here and Glossary in the fellow guide's " +
      "shape, breaking every cap once, because what a pasted page reads as, what stops one being stored and " +
      "that a copy pasted back is the same document are decided by the code that runs. Only `server-only` is " +
      "stubbed",
  ],
  [
    "course-page-top-bar.test.mjs",
    "runs the kit's measure of the editor's top bar (src/components/ui/EditorParts.tsx, its stylesheet and Next's link " +
      "stood in) against stand-ins for the bar and the browser's watch of its size, and draws the course pages' frame " +
      "(.tsx) in the Weeks tab world, because what the measure sets and which element holds the bar are decided by the " +
      "code that runs",
  ],
  [
    "course-older-page-saves-changes.test.mjs",
    "runs the older course page's choice of what its Save sends (src/features/courses/courseMeta.ts) through the real " +
      "client writer (courseMutations.ts, the Firebase client SDK stood in by its name), and draws the kind and colour " +
      "card (.tsx, its stylesheets, its select, its button and its writer stood in) with React's hooks drawn by hand, " +
      "to press it, because what reaches the course is decided by the code that runs",
  ],
  [
    "course-page-editor-words.test.mjs",
    "loads the course page's converter between Start here's words and the text editor's document " +
      "(src/lib/courses/weekEditor/coursePageDoc.ts) and the editor's extensions with a heading (.ts), and builds the " +
      "editor's own schema from them, because what a heading does and what a round trip keeps are decided by the code " +
      "that runs. Only `server-only` is stubbed",
  ],
  [
    "registration-status.test.mjs",
    "it executes the signup tracker end to end: the status rule, the three write helpers, and the " +
      "list, summary and profile-complete routes against one small fake database, because the claim " +
      "is about what an admin is SHOWN for a row whose stored status is stale, and that is decided " +
      "across five modules. `server-only`, `next/server`, the Admin SDK handle, the session and the " +
      "impersonation guard are stubbed; `firebase-admin/firestore` is the real one",
  ],
  [
    "raw-html-sinks.test.mjs",
    "it renders BlockView and BlockRenderer, a .tsx pair, with the real cleaner behind them, runs " +
      "personaliseBlocks and the seeded email copy, draws the public course page and calls the " +
      "newsletter preview route, because the claim is about what those draw and answer; only the " +
      "page's lookups, the session and `next/server` are stubbed",
  ],
  [
    "rich-text-save-bounds.test.mjs",
    "it executes the question the cleaner answers, the browser's writers of rich text with the browser SDK " +
      "recorded, and the routes that write or copy rich text against a store, because the claim is that a " +
      "save with a part longer than the site draws is refused with its line and writes nothing; only the " +
      "browser SDK, the session, the Admin SDK handle, the view-as guard and `next/server` are stubbed",
  ],
  [
    "html-neuter-reader.test.mjs",
    "it executes `neuterRichTextHtml` over several thousand generated documents and times it on " +
      "two hundred thousand characters, because the claim is about what the shipping reader writes " +
      "and how long it takes, and a copy of it would prove neither; nothing is stubbed",
  ],
  [
    "input-pattern-bounds.test.mjs",
    "it runs the `/api/register` handler up to its first gate with an oversized, a malformed and a " +
      "non-string address, because the order of the cap and the pattern is only real when the " +
      "handler is executed. Every door past the validation (the Admin SDK, the mailer, the captcha, " +
      "the rate limiter, the tracker writes) is stubbed, and the test asserts none of them is reached",
  ],
  [
    "app-frame.test.mjs",
    "executes src/layout/appNav.ts, the signed-in menu as data: its matchers decide which admin " +
      "page an address belongs to and `currentEntry` decides which menu entry is lit, and both " +
      "are held to the page files in the tree by running them rather than by reading their text",
  ],
  [
    "public-nav-pages.test.mjs",
    "executes src/layout/publicNav.ts, the public menus as data, and its own `addressOf`: which " +
      "entries are drawn and where each leads is decided by that function and by constants the " +
      "file imports, so the addresses are held to the page files in the tree by running the " +
      "module rather than by reading its text; nothing is stubbed",
  ],
  [
    "pwa-display-mode.test.mjs",
    "it executes `isStandaloneNow` (src/lib/pwa/displayMode.ts) against windows made of plain " +
      "objects, beside the script StandaloneFlag.tsx puts on every page, because the two are one " +
      "rule written twice and only running both on the same windows shows they agree; it also " +
      "runs src/app/manifest.ts for the display mode the rule relies on; nothing is stubbed",
  ],
  [
    "session-register.test.mjs",
    "it executes the register's page model and words (src/features/courses/sessionRegister/), which read the line " +
      "module's own tables and the kit's label helpers, and the server's one chooser of a register with its two doors " +
      "(server-only and the intake answer) stubbed; nothing else is stubbed, the graph is pure modules",
  ],
  [
    "sign-in-return.test.mjs",
    "it executes src/lib/signInReturn.ts (the guard on a return address, the cookie's text, the " +
      "tab's copy, what each end of a trip to Google takes) and the Google callback route's POST " +
      "handler. `next/server` is stubbed only to re-export the framework's real request and " +
      "response, so cookies are read and written by the code production runs; " +
      "`google-auth-library` is stood in for, because nobody but Google can sign a credential",
  ],
  [
    "site-path.test.mjs",
    "it executes the three askers of `safeReturnPath` that are not about signing in (the last page " +
      "an installed app had open, and the two modules that hand a destination to a notification), " +
      "because what each does with an address it is refused is only real when the module runs; " +
      "the notification modules' three doors (`./config`, `./preferences`, `./send`) are stubbed " +
      "so nothing is sent, and what would have been sent is kept to be looked at",
  ],
  [
    "slug-id.test.mjs",
    "it executes `slugId`, with the platform's random source replaced, because where the suffix " +
      "comes from and what happens to a byte that would bias it are both about the shipping code; " +
      "nothing is stubbed",
  ],
  [
    "home-words.test.mjs",
    "it executes `homeWords.ts`, the pure functions that say what the homepage's two buttons, " +
      "the chip on a programme and the sentence under This term read at each stage of the term, " +
      "in a time zone far from London, because the promise is the words a visitor is given and " +
      "a copy of the table would prove nothing; nothing is stubbed",
  ],
  [
    "hero-scene.test.mjs",
    "it executes `mountHero` and `startScene` against a page made of plain objects, because what " +
      "the homepage's scene gives back when it stops, whether it asks for a frame under reduced " +
      "motion and when a drag is held are only real when the modules run. `./engine.js` is stubbed " +
      "with the engine's own source, which is plain script this loader does not compile; nothing " +
      "else is stubbed",
  ],
  [
    "incubators-on-the-form.test.mjs",
    "it executes `incubatorWords.ts` and renders the incubator's page and the fellowships page " +
      "from a term with no, one and two incubators on its form, because what each page says for " +
      "each count is only real when the page is drawn. The term's fetcher, the list of published " +
      "courses, `next/link`, the network drawing and the stylesheets are stubbed",
  ],
  [
    "applications-place-next-words.test.mjs",
    "it composes the standard You are in email and draws the person's own page from one stored " +
      "form, for a place on a fellowship and on an incubator, because that the two say the same " +
      "thing for each kind is only real when both are run. `server-only`, `next/link`, the " +
      "router the reply buttons ask for and the two stylesheets are stubbed",
  ],
  [
    "applications-place-in-the-member-area.test.mjs",
    "it stores every way an application can stand and runs Home and the list of programmes " +
      "for each, on the server and drawn to HTML, because that neither page states an outcome " +
      "is only real when the pages run. `server-only`, three `next` modules, `next/link`, the " +
      "Admin SDK handle, the session, the hook that lists a member's runs, the public term, the " +
      "parts of Home that are not about an application, a run's card, the entrance wrapper and " +
      "the stylesheets are stubbed",
  ],
  [
    "email-unfilled-tokens.test.mjs",
    "it runs the placement email's composer over generated wording, the allocation publish " +
      "handler against a stored run, and every sender that fills tokens on its own seed copy, " +
      "because which tokens reach a reader is only real when the email is written and rendered. " +
      "`server-only`, `next/server`, the Admin SDK handle, the session, the view-as guard, the " +
      "standing check, the subscription, push and suppression doors and the mail door are stubbed",
  ],
  [
    "surveys-items.test.mjs",
    "it executes the survey item model, which reuses Worksheets' sanitiser and validators, with the template, " +
      "the box's words, both emails, the totals (Worksheets' own counting) and the spreadsheet's layout, so the " +
      "words tested are the ones that ship",
  ],
  [
    "intakes-public-reader.test.mjs",
    "it executes the public reader of per-course terms, the Apply button's states, the timeline's words and " +
      "the cards' markup, because what a visitor reads is only real when the markup is drawn. The Admin SDK " +
      "handle, `next/link`, the crest and the stylesheets are stubbed",
  ],
  [
    "kept-reads.test.mjs",
    "it executes the wrapper that keeps a public page's read for a minute and the JSON that carries a Date, a Map and a Set " +
      "across the cache, with a stand-in for Next's data cache that stores a result only after the read has returned. " +
      "`server-only`, the Admin SDK handle and `next/cache` are stubbed",
  ],
  [
    "kairos-choice.test.mjs",
    "it runs the account cascade over a stored Kairos choice, so its graph is the cascade, the member-record sweep " +
      "and the choice's own module; the rest of the suite drives the survey routes and pages through the survey world",
  ],
  [
    "surveys-required.test.mjs",
    "it executes the rule that a survey question is required unless marked optional (src/lib/surveys/items.ts), over " +
      "every template a survey is made from, and what answered means for each type, so the rule tested is the one the " +
      "answer form and both answer routes ask. Only `server-only` is stubbed",
  ],
  [
    "surveys-blanks-merge.test.mjs",
    "it executes the one merge of a survey's later answers, the blanks it finds against the questionnaire's own " +
      "templates, and the two answer normalisers that call it, so what every reader reads is the code that ships; " +
      "the rest of the suite walks the source as text",
  ],
  [
    "surveys-deletion.test.mjs",
    "it runs the account cascade and the form's destroy end to end over survey records, so its graph is both " +
      "cascades, the member-record sweep and the survey modules; what is under test is what each leaves behind",
  ],
  [
    "surveys-lead-tab.test.mjs",
    "it draws the programme's tab bar (a .tsx client component) to HTML on a loader of its own, because which tab is " +
      "open comes from Next's `useSelectedLayoutSegment`, which the leaving world's navigation does not answer, and " +
      "whether the lead is handed a Surveys link is only real when the bar is drawn. `next/navigation`, `next/link` and " +
      "the bar's stylesheet are stubbed",
  ],
  [
    "surveys-see-who.test.mjs",
    "besides the survey world's loader, it loads a survey's Results tab (.tsx, with the See who client part) on a loader " +
      "of its own with React's hooks drawn by hand (tests/lib/handRenderer.mjs), so the tab can be handed what the page " +
      "draws for another query while it stays mounted, as the router does; `next/link` and every stylesheet are stubbed",
  ],
  [
    "policy-acceptance.test.mjs",
    "it executes `needsPolicyAcceptance` (src/lib/legal/acceptance.ts) on a table of stored agreements, because " +
      "who the member area and a collaborator's space send to accept the policies is decided by comparing a stored " +
      "string with the versions the site serves, and only running it shows the answer; it runs again with " +
      "`./policies` stubbed to a list where privacy has moved on to 26 and the terms to 2, so the promise that a " +
      "later privacy version is told rather than asked is held before a later version exists",
  ],
  [
    "course-register-cover-pages.test.mjs",
    "it executes the pure page model and words of covering a register (src/lib/courses/registerCover/pageModel.ts " +
      "and pageWords.ts), because which weeks offer the ways to take a register, whose place a line names, who set " +
      "each line in the London clock and what the check before Finish lists are worked out by running them",
  ],
  [
    "policy-update-line.test.mjs",
    "it executes `policyUpdateLine` (src/lib/legal/updateLine.ts) against the real policy list and against lists " +
      "with `./policies` stubbed to other dates and marks, because whether Home says the policy changed is worked " +
      "out from a date and the London clock alone, and only running it on days either side of the week, in summer " +
      "and in winter, shows the answer; and it executes the store that keeps a dismissal " +
      "(src/lib/legal/updateLineDismissal.ts) against a browser's storage, one that refuses and another tab's " +
      "change, and renders Home's line as the server does, because what is written under which key, and that the " +
      "server's markup carries no line, are shown only by running them",
  ],
  [
    "coursework-use-cut-off.test.mjs",
    "it executes the privacy v13 cut-off (src/lib/legal/courseworkUse.ts) and the stamps that keep it " +
      "(courseworkUseStamp.ts) at their boundaries, because whether a row of coursework may leave its programme is " +
      "decided by comparing two stored instants, and only running the comparison shows which side of the moment a " +
      "row falls. Only `server-only` is stubbed; `firebase-admin/firestore` is the real one",
  ],
  [
    "account-deletion-move-reasons.test.mjs",
    "it runs the account deletion cascade over the History rows a move to another group writes, because which rows lose " +
      "their reason, and which stay as they were, is decided by the cascade's step and the move's own sentences together. " +
      "`firebase-admin/firestore` is stubbed with the cascade store's sentinels, and `server-only`, `next/server` and the " +
      "Firebase handles the cascade's graph imports are stubbed so that nothing reaches a project",
  ],
  [
    "course-ask-again.test.mjs",
    "besides the facilitator week world's loader for the routes and pages, it loads a task's own card on the week page " +
      "(TaskCard.tsx), the member writes and the card's own requests on their own with React's hooks drawn by hand " +
      "(tests/lib/handRenderer.mjs) and every stylesheet stood in, so the card asked for again is pressed and its request " +
      "reaches the real finish route; and, through a second such loader with the browser's doors stood in (the links, the " +
      "router, the signed-in user, the client database reading the world), the week's own page (WeekView.tsx), so the ask " +
      "reaches the task's card through the page's own tree while the page's reads go to the real routes",
  ],
  [
    "course-ask-the-team-from-the-card.test.mjs",
    "besides the facilitator week world's loader for the routes and pages, it loads the Requests list (RequestsList.tsx) " +
      "on its own with React's hooks drawn by hand (tests/lib/handRenderer.mjs), `next/link` and every stylesheet stood " +
      "in, so the switch about messages to the team is pressed as the person presses it, its request reaches the real " +
      "switch route, and the line the list draws under the switch after the press is the one that is read",
  ],
  [
    "course-ask-access-needs.test.mjs",
    "it runs the account deletion cascade over an access-needs ask and the records of its openings, beside the " +
      "leaving world's routes, because which documents go with the account and which records of an opening stay is " +
      "decided by the cascade's steps over both collections together. `firebase-admin/firestore` is stubbed with the " +
      "cascade store's sentinels, and `server-only`, `next/server` and the Firebase handles the cascade's graph " +
      "imports are stubbed so that nothing reaches a project",
  ],
  [
    "course-campuses.test.mjs",
    "it loads the campus module and its words, the campus form and the placing function, which are TypeScript, to " +
      "hold a group's four campuses, a person's three and the two lists of where else they can get to, the form's " +
      "ticks, whether a person can be placed in a group (with the painted week's reading and the grid codec it asks, " +
      "and the week plan's helper that turns an instant into London's day) " +
      "and the rules' list against one list in the code. None of the graph imports anything but pure modules and " +
      "types, so the loader is given no stubs: nothing in it reaches a project",
  ],
  [
    "course-explainers.test.mjs",
    "it drives scheduling and cancelling an explainer, its page, the review's list, both kinds of session ticket, " +
      "Home, the overview, \"Week N is open\" and the week's page on the facilitator week's world, and runs the " +
      "account cascade over the record, because who may explain, which sessions it opens and who reads it are " +
      "decided across the routes, the review's door, the sessions resolver, the tickets' readers and the week's " +
      "email together. The push mirror is stubbed to record what it is handed",
  ],
  [
    "week-review.test.mjs",
    "it drives the week review's page and both of its routes (privacy v15) on the facilitator week's world, and runs " +
      "the account cascade over its record, because what leaves for Claude, what comes back and who may see it are " +
      "decided across the routes, the review's gatherer, the coursework reader, the check-ins' pool and the session " +
      "reports' reader together. Claude's door and the push mirror are stubbed to record what they are handed",
  ],
  [
    "week-notes.test.mjs",
    "it drives a week's notes page and its draft, save and discard routes (privacy v15) on the facilitator week's " +
      "world, the profile's draft beside them, and runs the account cascade over the drafts and the notes, because " +
      "what leaves for Claude, what is kept and who may read it are decided across the routes, the notes' gatherer, " +
      "the coursework, feedback and ratings readers and the notes' own store together. Claude's door is stubbed to " +
      "record what it is handed",
  ],
  [
    "coursework-claude.test.mjs",
    "it drives the notes, draft, best-answers and Pangram routes (privacy v13) on the facilitator week's world, and " +
      "runs the account cascade over their records, because who may, what leaves for Claude or Pangram and what is " +
      "kept are decided across the routes, the shared coursework reader and the cut-off together. Claude's door is " +
      "stubbed to record what it is asked; Pangram's real client runs with `fetch` faked; the cascade gets the " +
      "cascade store's Firestore stub",
  ],
  [
    "notes-for-leads.test.mjs",
    "it drives the programme's notes routes and the admins' notes routes (privacy v15) on the facilitator week's " +
      "world as every persona, and executes the version 15 moment (src/lib/legal/reviewUse.ts) on its own, because " +
      "which notes a lead may read is decided across the programme's door, the form's place test, the one rule in " +
      "the notes model and two stored instants together. Claude's door is stubbed and never asked",
  ],
  [
    "intake-collections.test.mjs",
    "it executes the module that names a per-course term's collections and builds every id, and the server-only " +
      "one that names the committee's three, because what a builder refuses and what a parser reads back are only " +
      "real when they run. Only `server-only` is stubbed",
  ],
  [
    "intake-review-screens.test.mjs",
    "it executes the tab list, the lease exemption and the review components against the real routes' payloads, " +
      "because what a reviewer's page holds is only real when the real projection built it. Only `server-only`, " +
      "next/link and the stylesheets are stubbed",
  ],
  [
    "intakes-who-sees-what.test.mjs",
    "it executes every predicate a staff route for an intake asks, with the real standing check behind each, as " +
      "every kind of account, because who sees what is only real when the predicates and the bars answer together. " +
      "Only `server-only` is stubbed",
  ],
  [
    "intake-apply-screen.test.mjs",
    "it runs the apply screen's save queue, the authReturn rule and the per-course list over stand-ins; only `server-only` is stubbed",
  ],
  [
    "intake-decide-emails.test.mjs",
    "it renders the outcome email template and reads its words and fingerprints; only `server-only` is stubbed",
  ],
  [
    "intake-decide-screens.test.mjs",
    "it renders the Ready to send screen and the decide panel's slot; only `server-only`, the link and the style sheets are stubbed",
  ],
  [
    "intake-group-count.test.mjs",
    "it loads the placing board's pure model, its size and count, its words and the rings' model, to read a group's count at every edge; only `server-only` is stubbed",
  ],
  // ADDED (December 2026): chasing an offer nobody has answered.
  [
    "intake-offer-chase.test.mjs",
    "it renders the Offers view's Needs you and its two dialogs, and presses them over a stood-in fetch; `server-only`, the router, the modal, the hydrated buttons and the style sheets are stubbed",
  ],
  [
    "intake-admin-first.test.mjs",
    "it renders the decide panel's slot with an admin's Flags card beside it, for an admin and for a lead, because whether " +
      "drawing the card says anything is only real in the HTML; only `server-only`, the link and the style sheets are stubbed",
  ],
  [
    "admin-flag-columns.test.mjs",
    "it draws an intake's All applications and People tab with an admin's flag column answered and unanswered, because " +
      "whether a lead's screen draws anything of a flag is only real in the HTML; only `server-only`, React's `useState`, " +
      "the link and the style sheets are stubbed",
  ],
  [
    "intake-stage-email-library.test.mjs",
    "it loads the stage email's group function, parser and record reader, which import only each other and `server-only`",
  ],
  [
    "intake-stage-email-screen.test.mjs",
    "it renders the Email by stage view and the Review tab's views; only `server-only`, the link and the style sheets are stubbed",
  ],
  [
    "intake-stage-email-deletion.test.mjs",
    "it runs the account cascade and the term destroy against the cascade store; `server-only`, the Admin SDK's sentinels and the session are stubbed",
  ],
  [
    "intake-confirmation-email.test.mjs",
    "it renders the confirmation email template and reads its words and fingerprint; only `server-only` is stubbed",
  ],
  [
    "intake-days-readers.test.mjs",
    "it calls every function that turns one of an intake's four days into words, across the intake, course and public-page words modules; only `server-only` is stubbed",
  ],
  [
    "intakes-deletion.test.mjs",
    "it runs the round destroy and the account cascade over a per-course term's collections, so its graph is both " +
      "cascades, the member-record sweep, the audit rows and every normaliser; the Admin SDK's sentinels come from " +
      "the cascade store",
  ],
  [
    "intakes-term-writes.test.mjs",
    "it executes the question every writer of a per-course term asks and runs the writer that adds a course to a " +
      "term being destroyed or archived, because a refusal inside a transaction is only real when the transaction " +
      "runs; the Admin SDK's sentinels come from the cascade store",
  ],
  [
    "account-self-deletion-answer.test.mjs",
    "it runs the two routes a person deletes their own account through, and the cascade behind them, because what " +
      "a person is sent back is only real when the route answers; the session, the view-as guard and Auth are stubbed",
  ],
  [
    "ui-kit.test.mjs",
    "renders the shared kit's pill, confirm dialog, choice sheet, empty state, email line, saved line and list " +
      "skeleton, .tsx components, to HTML with Modal and their stylesheets stubbed, and runs the email words module",
  ],
  [
    "choice-cards.test.mjs",
    "renders the shared kit's choice cards and tick cards, .tsx components built on OptionRow, to HTML, so a card's " +
      "own second line and a card that cannot be chosen are held as drawn; only their two stylesheets are stubbed",
  ],
  [
    "intake-take-off.test.mjs",
    "besides the people world's loader, it loads the take-off question and the person page's door on their own with " +
      "Modal standing in as its content (a server render draws no dialog), so the sheet's done state and the door's " +
      "handlers are read without a browser; every stylesheet and Next's navigation are stubbed",
  ],
  [
    "course-this-week-rows.test.mjs",
    "executes the one reader of a week's This week (src/lib/courses/weekBlocks/thisWeekRows.ts) beside the readers that " +
      "count, list and time a week (done, what a week asks for, what is left, the packs page, a week's time) and the paste, " +
      "on every week with a This week the tree builds and on each with it taken out, because which rows count, when each " +
      "is due and that every reader agrees with the week page are decided by the code that runs. Only `server-only` is stubbed",
  ],
  [
    "course-hub-this-week-in-sections.test.mjs",
    "besides the written answers world's loader, it loads the progress page's module (a .tsx) on its own with the " +
      "browser's doors and stylesheets stood in, as that page's own suite does, to count a week in sections there",
  ],
  [
    "course-week-done-after-the-session.test.mjs",
    "besides the packs and cases world's loader, it loads the progress page's module (a .tsx) on its own with the " +
      "browser's doors and stylesheets stood in, as that page's own suite does, to count a week before and after its session",
  ],
  [
    "course-week-minutes-and-section-due.test.mjs",
    "executes the week model, the reader of a block's minutes, a section's sum, the save's settling of time words and " +
      "answers' dues, the one check of a sent answer's due, the Markdown both ways, the in-place editor and the " +
      "comparison, over every week the tree's suites and browser worlds build, because what a week reads back as is " +
      "decided by the code that runs. Only `server-only` is stubbed",
  ],
  [
    "course-week-fewest-and-most-words.test.mjs",
    "executes the one word rule for a written answer's and a task's fewest and most, the week model's reader and check " +
      "of a range with one end, the Markdown both ways, the words a person reads, a task's Finish, the week's check the " +
      "reminders read, a section's time said once, the history's comparison and the notice's letter, because what a " +
      "count stops is decided by the code that runs. Only `server-only` is stubbed",
  ],
  [
    "see-as-home.test.mjs",
    "besides the week blocks page world's loader, it loads See it as's course home and bar (.tsx) on their own with React's " +
      "hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link and navigation, the dialog, the browser's database, " +
      "My work's copy of the weeks and every stylesheet stood in, so the time question is answered and Add to calendar " +
      "pressed by the page's own handlers",
  ],
  [
    "see-as-pages.test.mjs",
    "besides the week blocks page world's loader, it loads See it as's two client parts (.tsx) on their own with React's " +
      "hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link and navigation, the browser's database and every " +
      "stylesheet stood in, so a box is typed in, a reading ticked, an answer sent and a task finished by the page's own handlers",
  ],
  [
    "co-facilitator-offer.test.mjs",
    "besides the hand-over world's loader, it loads the decision panel on an application to facilitate and the " +
      "Co-facilitators list (.tsx) on their own with React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link " +
      "and navigation and every stylesheet stood in, so the Co-facilitator card's paragraphs are read and Put back is pressed " +
      "against the real route, with the page's refresh handing the list the rows the server reads again",
  ],
  [
    "week-editor-ready.test.mjs",
    "besides the Weeks tab world's loader, it loads the week editor's page (.tsx) on its own with React's hooks drawn by " +
      "hand (tests/lib/handRenderer.mjs), Next's link and navigation, the kit's dialog and every stylesheet stood in, so the " +
      "page marks the week ready, chooses its owner, copies the week and offers to tell people through the real routes",
  ],
  [
    "week-editor-see-it-as.test.mjs",
    "besides the Weeks tab world's loader, it loads the week editor's page (.tsx) on its own with React's hooks drawn by " +
      "hand (tests/lib/handRenderer.mjs), Next's link and navigation, the kit's dialog and every stylesheet stood in, so the " +
      "page's See it as sends the week as typed to the real route and draws what it answers, and Mark as ready and Save meet who can open the week",
  ],
  [
    "week-editor-start-from-replace.test.mjs",
    "besides the Weeks tab world's loader, it loads the Weeks tab's Start from another term dialog (.tsx) on its own with " +
      "React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's navigation, the kit's dialog frame and every stylesheet " +
      "stood in, so Keep mine and Replace are pressed by the dialog's own handlers against the real route, with a read held open",
  ],
  [
    "course-week-save-stores.test.mjs",
    "loads the week editor's Save table of stores (stillShown.ts) and the week plan's lists of stores (kept.ts), .ts " +
      "modules, to hold the table to every store the tree keeps a week's rows in; only `server-only` is stubbed",
  ],
  [
    "week-editor-page.test.mjs",
    "besides the Weeks tab world's loader, it loads the week editor's page (.tsx) on its own with React's hooks drawn by " +
      "hand (tests/lib/handRenderer.mjs), Next's link and navigation, the kit's dialog and every stylesheet stood in, so the " +
      "page takes the week's lock, is typed in and saves through the real routes",
  ],
  [
    "week-editor-adding-and-moving.test.mjs",
    "runs the week editor's moves (.ts) over every week fixture, reads the kinds' own list (.tsx, every stylesheet and " +
      "Next's link stood in), and draws the add line, the block's menu and the rail's foot (.tsx) with React's hooks drawn " +
      "by hand, to press them",
  ],
  [
    "editor-list.test.mjs",
    "runs the kit's list order (.ts) and draws the kit's list of things inside a block (.tsx, its stylesheets and Next's " +
      "link stood in) with React's hooks drawn by hand and its drag file stood in by its name, to press it; and draws the " +
      "list's drag file (.tsx) with the drag package stood in by its name, to drive what the file hands it",
  ],
  [
    "week-editor-outcomes-session-further.test.mjs",
    "draws the week editor's outcomes, In the session and Go further (.tsx, every stylesheet stood in) on the page and in " +
      "the editor's own panel with React's hooks drawn by hand over the page's store (.ts), the list's drag file and the " +
      "words slot stood in by their names, and saves through the real Save route in the Weeks tab world",
  ],
  [
    "week-editor-pairs-and-laptops.test.mjs",
    "draws the week editor's panel for In the session (.tsx, every stylesheet stood in) with React's hooks drawn by hand " +
      "over the page's store (.ts), the list's drag file and the words slot stood in by their names, to press its two " +
      "switches, and saves through the real Save and pairs routes in the Weeks tab world",
  ],
  [
    "week-editor-dragging-and-copying.test.mjs",
    "runs the week editor's drag and copy rules (.ts) over every week fixture beside the moves they must agree with, and " +
      "draws the drag's handle and its lines (.tsx) with React's hooks drawn by hand, the kit's dialog, the menu's announcer " +
      "and every stylesheet stood in, to press them; and draws the drag surface (.tsx) with the drag package stood in by its " +
      "name, to drive what the surface hands it",
  ],
  [
    "week-editor-dragging-and-copying-saved.test.mjs",
    "besides the member pages world's loader, it draws the copy to another week's dialog (.tsx) with React's hooks drawn by " +
      "hand, the kit's dialog, Next's navigation and every stylesheet stood in, so the copy is read and saved through the real routes",
  ],
  [
    "course-piece-state.test.mjs",
    "runs the one function for where a piece of somebody's week stands and its words, .ts modules, as plain functions, " +
      "with nothing stubbed",
  ],
  [
    "certificate-rule-pieces.test.mjs",
    "runs the blocks' normaliser and the reader of the pieces that count towards a certificate, .ts modules, as plain " +
      "functions, with only server-only stubbed",
  ],
  [
    "certificate-rule-standing.test.mjs",
    "runs the one function for where somebody stands against an intake's certificate rule and the line it reads, .ts " +
      "modules, as plain functions, with only server-only stubbed",
  ],
  [
    "course-piece-facts.test.mjs",
    "runs the one builder of a piece's facts and the state it feeds, .ts modules, as plain functions, with only server-only " +
      "stubbed",
  ],
  [
    "course-save-and-next.test.mjs",
    "runs Save and next, a .ts module, against a recorder handed in place of the browser's fetch, beside the three routes' " +
      "words it falls back to; nothing stubbed",
  ],
  [
    "rating-scale.test.mjs",
    "renders the kit's ten-button rating scale, a .tsx component, to HTML with its stylesheet stubbed, and runs its two key " +
      "rules as plain functions",
  ],
  [
    "facilitator-standing.test.mjs",
    "it executes `src/lib/courses/facilitating/standing.ts` and the availability model it reads for real: the standing's " +
      "normaliser and Availability needed are pure, so its graph is those two modules and nothing is stubbed but server-only",
  ],
  [
    "course-joined-week-on-intake.test.mjs",
    "runs the first week of a seat on an intake's course (src/lib/courses/joinedWeekOnIntake.ts) over runs and groups the " +
      "real normalisers read and sessions the real resolver dates, on moments handed in, because which week a seat starts " +
      "at is decided by the code that runs. Only `server-only` is stubbed",
  ],
  [
    "course-visit-counter-deletion.test.mjs",
    "it runs the account deletion cascade over a person's places and their counters of changes to their sessions, " +
      "because which counters go with the account, and in which batch, is decided by the cascade's step over the places. " +
      "`firebase-admin/firestore` is stubbed with the cascade store's sentinels, and `server-only`, `next/server` and the " +
      "Firebase handles the cascade's graph imports are stubbed so that nothing reaches a project",
  ],
  [
    "course-hub-coursework-intake.test.mjs",
    "besides the facilitator pages world's loader, it loads the reading view's desk and its panel (.tsx) on their own with " +
      "React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link and navigation, the phone's sheet and every " +
      "stylesheet stood in, so the week is changed under a drawn panel and Save and next is pressed through the real " +
      "feedback and rating routes, because which week's feedback a press writes is decided by the components as they run",
  ],
  [
    "course-by-question.test.mjs",
    "besides the facilitator week world's loader, it loads reading by question's frame and column (.tsx) on their own with " +
      "React's hooks drawn by hand (tests/lib/handRenderer.mjs), Next's link and navigation, the progress bar, the dialog and " +
      "every stylesheet stood in, so the question is changed under a drawn column and its presses go through the real " +
      "ratings and read marks routes, because which piece a press writes is decided by the components as they run",
  ],
]);

/**
 * The forty-one suites that still carry a hand-copied loader, frozen.
 *
 * One reason covers the list, because it is one decision: each of these works
 * today, each one's module graph stops short of a `.tsx`, and rewriting them
 * all would be a large diff with no failure behind it. They are here so the
 * check below can tell an OLD copy from a NEW one. That distinction is the
 * whole point: a check that only asks its question of files importing the
 * shared loader would pass a forty-fourth copy pasted into a new suite, which
 * is exactly how this class arrived twice already. The next person to write a
 * suite that reaches an email template would meet the same bare `SyntaxError`
 * and nothing would tell them why.
 *
 * Checked both ways. A file missing from the list fails (import the shared
 * loader instead of pasting a copy), and an entry whose file no longer has a
 * copy fails (migrate it, then delete its line here, so the list can only
 * shrink). Deleting the last entry deletes the check.
 */
const LEGACY_LOADERS = [
  "account-deletion-admission-roles.test.mjs",
  "account-deletion-attendance.test.mjs",
  "account-deletion-memberships.test.mjs",
  "admissions-apply-flow.test.mjs",
  "admissions-appointment-decide.test.mjs",
  "admissions-appointment-round.test.mjs",
  "admissions-predicates.test.mjs",
  "admissions-round-console.test.mjs",
  "admissions-stage-ids.test.mjs",
  "admissions-status-hub.test.mjs",
  "course-cohort-audience.test.mjs",
  "course-deletion.test.mjs",
  "course-enrol.test.mjs",
  "course-group-resolve.test.mjs",
  "course-pages.test.mjs",
  "course-programme-page.test.mjs",
  "course-schedule-changes.test.mjs",
  "course-sessions.test.mjs",
  "course-streams.test.mjs",
  "course-task-mirror.test.mjs",
  "course-templates.test.mjs",
  "course-window.test.mjs",
  "data-exports.test.mjs",
  "form-question-limits.test.mjs",
  "impersonation-guard.test.mjs",
  "member-conduct-flag.test.mjs",
  "membership-grant-route.test.mjs",
  "membership-import-routes.test.mjs",
  "membership-import.test.mjs",
  "membership.test.mjs",
  "privacy-policy.test.mjs",
  "push-preferences.test.mjs",
  "recaptcha-bypass.test.mjs",
  "scheduler.test.mjs",
  "task-artefact.test.mjs",
  "unmarked-registers.test.mjs",
  "week-plan.test.mjs",
  "worksheet-editor-helpers.test.mjs",
  "worksheet-respond-helpers.test.mjs",
  "worksheets-circulation-view.test.mjs",
  "worksheets-model.test.mjs",
];

/**
 * A CALL to the compiler, in either shape a copy is written in: qualified on
 * the compiler object, or destructured out of it and called bare. It matches a
 * call rather than the name, so the prose in this file, which names the
 * function repeatedly and never follows it with an opening bracket, is not
 * itself read as a loader.
 */
const LOCAL_LOADER = /\btranspileModule\s*\(/;

/**
 * Every `*.test.mjs` under `tests/`, at any depth. The recursion is not
 * decoration: this change created `tests/lib/`, and a suite parked in a
 * subdirectory is exactly the one a top-level-only walk would stop seeing.
 */
function testFiles() {
  return readdirSync(TESTS_DIR, { recursive: true })
    .map((entry) => entry.split(sep).join("/"))
    .filter((name) => name.endsWith(".test.mjs"))
    .sort();
}

function readTest(name) {
  return readFileSync(join(TESTS_DIR, name), "utf8");
}

const importsSharedLoader = (source) => source.includes("lib/tsLoader.mjs");

describe("one loader per file", () => {
  test("no file imports the shared loader AND defines its own", () => {
    const offenders = testFiles().filter((name) => {
      const source = readTest(name);
      return importsSharedLoader(source) && LOCAL_LOADER.test(source);
    });

    assert.deepEqual(
      offenders,
      [],
      "these files have two loaders in them. Delete the local `transpileModule` dance and " +
        "move its `STUBS` into `createLoader({ stubs })`: a file with both will quietly " +
        "load half its graph through a loader that cannot read JSX.",
    );
  });

  test("no suite outside the frozen list carries a hand-copied loader", () => {
    const copies = testFiles().filter((name) => LOCAL_LOADER.test(readTest(name)));

    assert.deepEqual(
      copies,
      [...LEGACY_LOADERS].sort(),
      "a suite is compiling TypeScript with a loader of its own. If it is NEW, delete the " +
        "copy and `import { createLoader } from \"./lib/tsLoader.mjs\"`: a copy cannot read " +
        "a `.tsx`, so the first email template its graph reaches will kill the whole file " +
        "with a bare SyntaxError before one test runs, which is the afternoon this shared " +
        "loader exists to give back. If instead a listed suite has just been MIGRATED, " +
        "delete its line from `LEGACY_LOADERS` and add it to `USERS` with its reason.",
    );
  });

  test("every user of the shared loader is registered, with a reason", () => {
    const users = testFiles().filter((name) => importsSharedLoader(readTest(name)));

    assert.deepEqual(
      users,
      [...USERS.keys()].sort(),
      "the register in this file and the suites importing `tests/lib/tsLoader.mjs` disagree. " +
        "Add the new suite with the reason its graph needs the shared loader, or delete the " +
        "entry for a suite that no longer uses it.",
    );

    for (const [name, why] of USERS) {
      assert.ok(
        typeof why === "string" && why.length > 30,
        `${name} needs a written reason, not a placeholder`,
      );
    }
  });

  test("no registered file still stubs an email template to dodge JSX", () => {
    // The stubs this change deleted, named. A template stub that comes back is
    // either a real need (a suite that wants to assert on props rather than on
    // HTML, which should say so in a comment) or the old reflex returning, and
    // the failure message asks the question rather than assuming.
    const offenders = [];
    for (const name of USERS.keys()) {
      const source = readTest(name);
      for (const [specifier] of source.matchAll(/"@\/emails\/[A-Za-z]+"/g)) {
        offenders.push(`${name}: ${specifier}`);
      }
    }

    assert.deepEqual(
      offenders,
      [],
      "the shared loader compiles `.tsx`, so an email template no longer has to be stubbed. " +
        "If a suite stubs one for a different reason, that reason belongs in a comment and " +
        "this check belongs alongside it.",
    );
  });
});
