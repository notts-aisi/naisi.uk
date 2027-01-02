/**
 * "SEE IT AS" CANNOT WRITE, AND READS NOBODY, BY CONSTRUCTION.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class this guards
 *
 * "See it as" draws a course's week pages, Start here, the Glossary and the
 * course home for a reader who is nobody (a participant, a facilitator, a co-facilitator or
 * somebody with a place and no group yet), for an admin or the course's lead,
 * with the member's own components. Typing, ticking, sending and finishing
 * work there, held in the page: nothing may reach a route or the database,
 * and nothing of a real person may be read for it. Each way that could
 * quietly stop being true is a class, held here as a class, not as the one
 * shape a write had the day this was written:
 *
 *  1. ANYTHING IN THE BROWSER THAT CAN SEND, READ OR KEEP. Every module a
 *     "See it as" page runs in the browser (each `"use client"` module it
 *     reaches, and everything that one imports, at any depth) is failed on:
 *     any import of the Firebase client (database, storage, sign-in) or of
 *     the Admin SDK, however it is named; the app's own client handle
 *     (`src/lib/firebase/client.ts`); and each kind in `SENDS`, read with the
 *     strings kept: the name `fetch` in any form (`fetch(`, `fetch.call`,
 *     `globalThis["fetch"]`), `XMLHttpRequest`, `sendBeacon`, `WebSocket`,
 *     `EventSource`, a `<form action=`, an image or a frame the browser
 *     loads, a ping, a prefetch, a preload or a connection, a navigation
 *     built in code (`window.location =` among them), an address put in the
 *     history, a window opened, a worker, `postMessage`, the browser's
 *     lasting and tab storage, a cookie, a style that loads an address
 *     (`url(`), a video, a sound or an embed, an element made in code that
 *     loads, a dynamic import the walk cannot read, a form with nothing to
 *     stop the browser sending it, and an address handed to a link or the
 *     router that is built from what the page holds (its state or a ref) or
 *     from a box's value. A module is let do one of those only with why
 *     (`SEND_EXCEPTIONS`). Every module the pages reach,
 *     server or browser, is failed on carrying `"use server"`: a server
 *     action is a write any card could call.
 *  2. THE LIVE WRITES. Every write a member's week page and course home make
 *     goes through one interface (`src/features/courses/memberWrites.tsx`); the functions
 *     behind it live in the modules listed in `WRITE_MODULES`, reached only
 *     through the live provider (`memberWritesLive.tsx`), the one module
 *     allowed to write, which no "See it as" page reaches at any depth.
 *  3. A PERSON'S DATA, ON THE SERVER OR IN THE BROWSER. The "See it as" pages,
 *     `src/features/courses/seeItAs/` and `src/lib/courses/seeItAs/` (the week
 *     editor's view of a week as typed among them), and the one route that
 *     draws a week as typed for the editor (`SEE_AS_ROUTE`), are
 *     walked together, with everything they import, at any depth, but for the
 *     overview route (whose named pieces are pinned, `OVERVIEW_PIECES`) and
 *     the rules it asks whose other half reads a person (pinned,
 *     `PINNED_RULES`). Two things are read of every module it enters:
 *      - ITS IMPORTS. Every module under `src/lib/firestore/` is classified a
 *        person's or nobody's (`STORE_MODULES`, checked against the folder,
 *        so a new one cannot arrive unclassified), and with `PERSON_READERS`
 *        that makes `PER_PERSON`. An import of any of them, from any module
 *        below, fails, unless it is one of the `PURE_IMPORTS`: a named limit,
 *        id or pure function taken by one named module, each with why it
 *        reads nobody. So does an import of another route (whose handler
 *        reads as its caller), a call of a route's handler, and a dynamic
 *        import the walk cannot read.
 *      - ITS READS. The argument of every `.collection(` and
 *        `.collectionGroup(`, and the first segment of a `.doc("a/b")` path,
 *        in every module entered but a person's store (held by its imports).
 *        A collection not listed for that module in `COLLECTION_READS` fails;
 *        so does a read the guard cannot name (a `db.doc(path)` with the path
 *        in a variable, a list of every collection or document), unless
 *        listed with the collection its words name (`UNREADABLE_READS`).
 *      - ITS REQUESTS. A module on the way that sends a request (the name
 *        `fetch`) fails, unless listed with why (`SERVER_REQUESTS`, empty):
 *        a request from the server could carry the staff member's own
 *        session to a route that reads as its caller.
 *     And a person's store, a pinned rule or a route the walk reaches with
 *     no import read here pointing at it fails: the walk and this guard's
 *     own reading of imports cannot disagree in silence.
 *  4. A SESSION CHANGE: signing in as somebody, a cookie or a view-as marker.
 *     The staff member stays signed in as themselves.
 *  5. A CARD WITH NO PROVIDER ABOVE IT. Outside any provider the seam refuses
 *     every write and sends nothing, so a card that asks it, drawn on a
 *     member's page with no live provider above it, would do nothing when
 *     pressed. Every page or layout that reaches such a card reaches it
 *     through a module that draws a provider (`DRAWS_A_PROVIDER`), or through
 *     one of two named ways of drawing the cards with none, each held by what
 *     the module draws: SHUT, every card handed `canWrite={false}`
 *     (`DRAWS_THEM_SHUT`), or INERT, every card inside a page element that
 *     always carries `inert`, in a module that imports no provider
 *     (`DRAWN_INERT`). Both are checked both ways.
 *
 * Every registry here is checked both ways (a listed module that no longer
 * writes, a pure import, a pinned name or a read nobody makes any more, a
 * store module unclassified or gone, fails), and a specifier the walk cannot
 * resolve, or one that resolves to a file the walk does not read, fails
 * rather than passes quietly.
 *
 * ## Its own self-test
 *
 * `RED_CASES` puts each way round a guard back, in memory, over the real tree
 * (`walkEachFrom`'s `overrides`), and holds that the guard finds it: a write
 * from the Firebase client imported under another name, a `"use server"`
 * module reached from a card, `fetch.call`, a live read as the signed-in
 * person, a person's store one import away from the payload and straight in a
 * page, the staff member's own seat read into the payload, a stream opened
 * from a card, a read written by collection name in the payload, a store no
 * older list named, another route's handler, a dynamic import by a template
 * literal (in the payload and in a card), an image address built from typed
 * words, a type alias with no semicolon hiding the import under it (in a
 * card, and before the person half's own reading of imports in the payload),
 * an import of a file the walk does not read, a style, a video, a cookie, an
 * assignment to `window.location`, a form with nothing to stop it, a link and
 * a router push built from typed words, a document read by a path in a
 * variable, every collection listed, a request from the server, the
 * course home's props built from the staff member's own seat (the time
 * question's reader) or with the leave rule's read of a person's own row, and
 * each way round the cards drawn inert: a card outside its inert element, an
 * inert that is conditional or handed to a component, a card drawn in an
 * attribute's value, a file that draws one inert and is not listed, a listed
 * file that imports the live provider, and one that no longer draws a card.
 *
 * ## What is not held
 *
 * An address built from typed words is found by name: a link or a router
 * push whose address names something the module holds in its state or a ref,
 * or a box's value. Words carried through a function's argument, or another
 * module's state, into an address are not followed.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { FROM_STATEMENT, SRC, importersOf, isClientModule, repoPath, resolveSpecifier, stripComments, walkEachFrom } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { LIVE_PROVIDER, SEAM, WRITE_MODULES } from "./lib/memberWriteModules.mjs";

const ROOT = join(SRC, "..");
const abs = (path) => join(ROOT, path);

const OVERVIEW_ROUTE = "src/app/api/courses/runs/[runId]/overview/route.ts";
const RUN_HOME_VIEW = "src/features/courses/RunHomeView.tsx";

/** The app's own handles on the Firebase client: reaching one is reaching the database, storage or sign-in. */
const CLIENT_HANDLES = {
  "src/lib/firebase/client.ts": "the app's Firebase client: its database, its storage and its sign-in, as the signed-in person",
};

/** Packages no module in the browser may import, under any name: the Firebase client (database, storage, sign-in) and the Admin SDK. */
const SENDING_PACKAGES = /^(?:@?firebase|firebase-admin)(?:\/|$)/;

/** Each way a module in the browser can send or read, by what it looks like in code with its strings kept. */
const SENDS = [
  ["a request (the name fetch)", /\bfetch\b/],
  ["a request (XMLHttpRequest)", /\bXMLHttpRequest\b/],
  ["a beacon", /\bsendBeacon\b/],
  ["a socket", /\bWebSocket\b/],
  ["a stream from the server", /\bEventSource\b/],
  ["a form posting to an action", /<form\b[^>]*\baction\s*=/],
  ["an image the browser fetches", /<img\b|\bnew\s+Image\b/],
  ["a frame the browser loads", /<iframe\b/],
  ["a ping on a link", /\bping\s*=\s*[{"']/],
  ["a prefetch the browser makes", /\brel\s*=\s*\{?\s*["'`]prefetch/],
  ["a preload or a connection the browser opens", /\brel\s*=\s*\{?\s*["'`]pre(?:load|connect)/],
  ["a navigation built in code", /\blocation\.(?:assign|replace|href)\b|\b(?:window|document|globalThis|self)\.location\s*=(?!=)/],
  ["an address put in the history", /\bhistory\.(?:push|replace)State\b/],
  ["a window opened", /\bwindow\.open\s*\(/],
  ["a worker", /\bnew\s+(?:Shared)?Worker\b/],
  ["a message to another window or a worker", /\bpostMessage\b/],
  ["the browser's lasting storage", /\b(?:localStorage|indexedDB)\b/],
  ["the browser's tab storage", /\bsessionStorage\b/],
  ["a cookie", /\bdocument\.cookie\b|\bcookieStore\b/],
  ["a style that loads an address", /\burl\(/],
  ["a video, a sound or an embed the browser loads", /<(?:video|audio|source|embed|object)\b|\bnew\s+Audio\b/],
  ["an element made in code that loads", /\bcreateElement\(\s*["'](?:img|iframe|script|link|video|audio|source|embed|object)["']/],
  ["a dynamic import the walk cannot read", /\bimport\s*\(\s*(?!["'])/],
];

/** A form the browser sends itself: one with no action sends a request to the page, with every named box in its address, unless the page stops it. */
const FORM_SENT = "a form the browser sends";
/** An address built from what the page holds (its state or a ref), or from a box's value: a link the browser prefetches, or a page asked for, carrying the words. */
const TYPED_ADDRESS = "an address built from what was typed";

/** The names a module holds what is typed in: each `useState` value and each `useRef`. */
function heldNames(code) {
  const names = new Set();
  for (const [, name] of code.matchAll(/\bconst\s*\[\s*([A-Za-z_$][\w$]*)\s*,\s*[A-Za-z_$][\w$]*\s*\]\s*=\s*useState\b/g)) names.add(name);
  for (const [, name] of code.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*useRef\b/g)) names.add(name);
  return names;
}

/** Every address a module hands a link or the router: the expression in each `href={...}` and each `router.push(...)`, `.replace(...)` or `.prefetch(...)`. */
function addressesIn(code) {
  return [...code.matchAll(/\bhref\s*=\s*\{([^}]*)\}/g), ...code.matchAll(/\brouter\.(?:push|replace|prefetch)\s*\(([^)]*)\)/g)].map(([, expression]) => expression);
}


/**
 * THE ONE MODULE IN THE BROWSER HALF ALLOWED A KIND OF `SENDS`, with why:
 * it keeps nothing typed, ticked or sent and leaves the page with nothing.
 * Checked both ways: it is still reached, and still does it.
 */
const SEND_EXCEPTIONS = {
  "src/features/courses/PacingBanner.tsx": {
    kinds: ["the browser's tab storage"],
    why: "whether the reader closed the banner that says they are looking ahead, kept for the tab and nothing else: it holds no word anybody typed and is read by nobody but the banner",
  },
  "src/features/courses/seeItAs/SeeAsBar.tsx": {
    kinds: [TYPED_ADDRESS],
    why: "the choice of group: the router goes to the same page for the group chosen, and the choice's value is a group id the page itself listed from the run's own groups, never words anybody typed",
  },
  "src/features/courses/weekBlocks/PredictionsCard.tsx": {
    kinds: [TYPED_ADDRESS],
    why: "the link to the week the sealed card opens in: a week number from the card's own view (what the route handed back, or See it as's answer), never words anybody typed",
  },
  "src/features/courses/weekly/AddToCalendar.tsx": {
    kinds: [TYPED_ADDRESS],
    why: "the person's own calendar links, as the route hands them back, held in the dialog's state; in See it as the route is never asked and no link is handed back",
  },
  "src/hooks/useHistoryDismiss.ts": {
    kinds: ["an address put in the history"],
    why: "an entry with no address of its own, so the back gesture closes the open sheet: the page's address, and every word in it, stay as they were",
  },
};

/** A server action, as its directive. */
const USE_SERVER = /["']use server["']/;

const PERSON = "a person's";
const NOBODYS = "nobody's";

/**
 * EVERY MODULE UNDER `src/lib/firestore/`, CLASSIFIED: whether it holds
 * something of a person, or by a person (`PERSON`), or nothing of anybody's
 * (`NOBODYS`), each with why. Checked both ways against the folder, so a new
 * store module cannot arrive unclassified: classify it here before "See it
 * as" can reach it. "See it as" reads the run, its course, its weeks and its
 * groups; a reader with no account has none of a person's.
 */
const STORE_MODULES = {
  "src/lib/firestore/accountDeletion.ts": [PERSON, "deleting an account: it addresses every record a person has"],
  "src/lib/firestore/admissionApplicationPrivate.ts": [PERSON, "a person's access-requirements answer"],
  "src/lib/firestore/admissionApplications.ts": [PERSON, "a person's application to an intake"],
  "src/lib/firestore/admissionAssessments.ts": [PERSON, "what was made of one person's application"],
  "src/lib/firestore/admissionReviews.ts": [PERSON, "a reviewer's scored assessment of one applicant"],
  "src/lib/firestore/admissionRounds.ts": [NOBODYS, "an intake: its dates, programmes and questions"],
  "src/lib/firestore/applicationEmails.ts": [NOBODYS, "the application emails' templates"],
  "src/lib/firestore/calendarLinks.ts": [PERSON, "a person's private calendar link"],
  "src/lib/firestore/checkInWeeks.ts": [PERSON, "a programme's check-ins as they first showed its lead: people's answers"],
  "src/lib/firestore/courseLookedAt.ts": [PERSON, "when one member of staff last looked at each view of a course's Feedback tab: about that person"],
  "src/lib/firestore/circulations.ts": [PERSON, "a worksheet sent to people, and their answers"],
  "src/lib/firestore/collaborators.ts": [PERSON, "a collaborator's application and profile"],
  "src/lib/firestore/comments.ts": [PERSON, "comments people write on tasks"],
  "src/lib/firestore/conductFlagMarker.ts": [PERSON, "whether a person's record holds a flag"],
  "src/lib/firestore/config.ts": [NOBODYS, "the courses feature's runtime settings"],
  "src/lib/firestore/courseAccessNeedsWords.ts": [PERSON, "what a member wrote in an access-needs ask"],
  "src/lib/firestore/courseApplications.ts": [PERSON, "a member's application to a course run"],
  "src/lib/firestore/courseAttendance.ts": [PERSON, "a group's registers: everybody's marks and the facilitators' notes"],
  "src/lib/firestore/courseAudit.ts": [PERSON, "the log of what the team did, naming whom they did it to"],
  "src/lib/firestore/courseDeletion.ts": [PERSON, "destroying a run: it addresses every person's records on it"],
  "src/lib/firestore/courseElsewhereAsks.ts": [PERSON, "asking one person whether they can get to another campus"],
  "src/lib/firestore/courseEmails.ts": [NOBODYS, "the course emails' templates"],
  "src/lib/firestore/courseEnrolments.ts": [PERSON, "a person's seat on a run"],
  "src/lib/firestore/courseExcusedRequests.ts": [PERSON, "a person's word that they will miss a week"],
  "src/lib/firestore/courseExercises.ts": [PERSON, "a person's reflections, fill-in boxes, tasks, link boxes and written answers"],
  "src/lib/firestore/courseExplainers.ts": [NOBODYS, "an explainer the team scheduled for a session: its topic and minutes, and on the staff side who gives it; nothing a person on the course wrote or did"],
  "src/lib/firestore/courseFacilitatorGuide.ts": [NOBODYS, "a course's facilitator guide"],
  "src/lib/firestore/courseFeedback.ts": [PERSON, "the feedback on a person's work"],
  "src/lib/firestore/courseFreeAsks.ts": [PERSON, "asking one person to check their week and campuses"],
  "src/lib/firestore/courseGroupNotes.ts": [PERSON, "a group's facilitators' notes about the people in it"],
  "src/lib/firestore/courseGroupSharedNotes.ts": [PERSON, "the notes a group's people share"],
  "src/lib/firestore/courseGroups.ts": [NOBODYS, "a group: its name, session, room, campus and facilitators, the facts every member of it reads"],
  "src/lib/firestore/courseHandReminders.ts": [PERSON, "a reminder by hand about one person's week"],
  "src/lib/firestore/courseMaterialNotes.ts": [PERSON, "a facilitator's own note on a piece of material"],
  "src/lib/firestore/courseMemberRequests.ts": [PERSON, "a person's requests of the team"],
  "src/lib/firestore/courseNoteDrafts.ts": [PERSON, "a draft note about one person's week"],
  "src/lib/firestore/coursePacksAndCases.ts": [PERSON, "a person's packs, cases and ready marks"],
  "src/lib/firestore/coursePages.ts": [NOBODYS, "a course's public page"],
  "src/lib/firestore/coursePageSave.ts": [NOBODYS, "the one check of a save of a course's public page: course copy, and whether a course is published"],
  "src/lib/firestore/coursePairs.ts": [PERSON, "who a group's people are paired with"],
  "src/lib/firestore/coursePredictions.ts": [PERSON, "a person's sealed predictions"],
  "src/lib/firestore/courseProgress.ts": [PERSON, "a person's ticks, ratings and private notes"],
  "src/lib/firestore/courseRequests.ts": [PERSON, "a person's requests: a visit to another group, a move"],
  "src/lib/firestore/courseSessionReports.ts": [PERSON, "a facilitator's report on a session, about its people"],
  "src/lib/firestore/courseTasks.ts": [PERSON, "a person's course weeks on their own task board"],
  "src/lib/firestore/courseTeamAsks.ts": [PERSON, "a person's message to the team"],
  "src/lib/firestore/courseTemplates.ts": [NOBODYS, "frozen curriculum, and the counts a retrospective carries"],
  "src/lib/firestore/courseUpdates.ts": [PERSON, "the messages a run's people are sent"],
  "src/lib/firestore/courseWeekReviews.ts": [PERSON, "what was said of one week's work, the people's"],
  "src/lib/firestore/courseWeekWork.ts": [PERSON, "a person's stored weeks: when they pressed Submit"],
  "src/lib/firestore/courseWorkLog.ts": [PERSON, "what a person did to their own week, and when"],
  "src/lib/firestore/courseWorkRatings.ts": [PERSON, "the team's ratings of a person's written work"],
  "src/lib/firestore/courses.ts": [NOBODYS, "a course, its runs and their weeks"],
  "src/lib/firestore/dataExports.ts": [PERSON, "the record of each export, naming who made it"],
  "src/lib/firestore/destroyAudit.ts": [PERSON, "the record of each destroy, naming who made it"],
  "src/lib/firestore/emailDocId.ts": [NOBODYS, "a document id worked out from an address handed to it; it stores nothing"],
  "src/lib/firestore/emailSends.ts": [PERSON, "every email sent, by address"],
  "src/lib/firestore/eventAudiences.ts": [NOBODYS, "who an event is for, as a choice and never a list"],
  "src/lib/firestore/eventCheckIns.ts": [PERSON, "a person who came to an event"],
  "src/lib/firestore/eventInvitations.ts": [PERSON, "a person invited to an event"],
  "src/lib/firestore/events.ts": [PERSON, "events, and the sign-ups people make to them"],
  "src/lib/firestore/linksPage.ts": [NOBODYS, "what the links page says"],
  "src/lib/firestore/memberConductFlags.ts": [PERSON, "the flags on a person's record"],
  "src/lib/firestore/memberRecords.ts": [PERSON, "what the committee keeps about a person"],
  "src/lib/firestore/membershipImports.ts": [PERSON, "the membership list, one row per person"],
  "src/lib/firestore/memberships.ts": [PERSON, "membership periods and each member's tier"],
  "src/lib/firestore/messageSends.ts": [PERSON, "each message sent, and to whom"],
  "src/lib/firestore/newsletterBlocks.ts": [NOBODYS, "the blocks a newsletter or an event page is written in"],
  "src/lib/firestore/newsletterDrafts.ts": [NOBODYS, "newsletter drafts the committee writes for everybody"],
  "src/lib/firestore/notifications.ts": [PERSON, "a person's notification settings"],
  "src/lib/firestore/offerReminders.ts": [PERSON, "chasing one person's offer"],
  "src/lib/firestore/groupReminders.ts": [PERSON, "chasing one person's answer about their group"],
  "src/lib/firestore/projects.ts": [PERSON, "a project and the people on it"],
  "src/lib/firestore/recordOpenings.ts": [PERSON, "each opening of a person's confidential record"],
  "src/lib/firestore/registrationProfiles.ts": [PERSON, "whether an account has a profile behind it"],
  "src/lib/firestore/registrationWrites.ts": [PERSON, "the sign-up tracker's writes about an account"],
  "src/lib/firestore/registrations.ts": [PERSON, "the sign-up tracker: one row per account made"],
  "src/lib/firestore/schedulerConfig.ts": [NOBODYS, "the scheduler's switch and settings"],
  "src/lib/firestore/schedulerCursors.ts": [NOBODYS, "where a scheduled job left its place"],
  "src/lib/firestore/schedulerMarkers.ts": [PERSON, "what each scheduled job claimed to send, to whom"],
  "src/lib/firestore/schedulerRuns.ts": [NOBODYS, "one receipt per run of the scheduler"],
  "src/lib/firestore/slugId.ts": [NOBODYS, "a readable document id; it stores nothing"],
  "src/lib/firestore/sourceSheets.ts": [NOBODYS, "the sources behind printed material"],
  "src/lib/firestore/subscriptions.ts": [PERSON, "who is subscribed to what, by address"],
  "src/lib/firestore/suppression.ts": [PERSON, "the addresses mail is not sent to"],
  "src/lib/firestore/surveyQuestionSets.ts": [NOBODYS, "the questions each kind of survey starts with"],
  "src/lib/firestore/surveys.ts": [PERSON, "surveys and people's answers to them"],
  "src/lib/firestore/taskActivity.ts": [PERSON, "what people did on a task"],
  "src/lib/firestore/taskAttachments.ts": [PERSON, "what people attached to a task"],
  "src/lib/firestore/taskEmailConfig.ts": [NOBODYS, "the task emails' switch"],
  "src/lib/firestore/taskTemplates.ts": [NOBODYS, "the templates tasks start from"],
  "src/lib/firestore/tasks.ts": [PERSON, "tasks, assigned to people"],
  "src/lib/firestore/trackedLinks.ts": [NOBODYS, "short links and where they go"],
  "src/lib/firestore/uniEmailOwnership.ts": [PERSON, "which account owns a university address"],
  "src/lib/firestore/users.ts": [PERSON, "a person's account and profile"],
  "src/lib/firestore/worksheets.ts": [NOBODYS, "a worksheet in the library: its questions; the answers are circulations'"],
};

/**
 * THE READERS OF A PERSON OUTSIDE `src/lib/firestore/`: the modules that read
 * a person's own record for the member's pages, each with what it reads.
 */
const PERSON_READERS = {
  "src/features/courses/progressMutations.ts": "the writer of a person's own ratings and notes",
  "src/lib/courses/sharedNotes/readers.ts": "the reader of a group's shared notes, for a person",
  "src/lib/courses/ownAttendance.ts": "a person's own row out of their group's registers",
  "src/lib/courses/packsAndCases/readers.ts": "the reader of a person's own packs, cases and ready marks",
  "src/lib/courses/predictions/own.ts": "the reader of a person's own predictions card",
  "src/lib/courses/pairs/readers.ts": "the reader of a person's own pairs",
  "src/lib/courses/certificates/record.ts": "a person's certificate",
  "src/lib/courses/feedback/readers.ts": "the reader of the feedback on a person's own work",
  "src/lib/courses/weekWork/readers.ts": "the reader of a person's own stored weeks and everybody's counts",
  "src/lib/surveys/waiting.ts": "the survey card waiting for a person, the before survey's among them",
  "src/lib/surveys/answer.ts": "a person's survey answers",
};

/** Every module "See it as" may take nothing from but the `PURE_IMPORTS`: each store holding a person's, and each reader of one. */
const PER_PERSON = {
  ...Object.fromEntries(Object.entries(STORE_MODULES).flatMap(([file, [kind, why]]) => (kind === PERSON ? [[file, why]] : []))),
  ...PERSON_READERS,
};

/**
 * THE NAMES A MODULE TAKES FROM A STORE'S MODULE THAT READ NOBODY: a length
 * limit, the id a row would have, or a pure function of what it is handed,
 * by importer and store, each with why.
 * Any other import of a listed store, from any module the walk reaches,
 * fails; and every entry here must still be imported, with exactly these
 * names, or it is stale.
 */
const PURE_IMPORTS = {
  "src/features/courses/weekBlocks/ReflectStop.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["REFLECTION_MAX_CHARS"],
    why: "the most characters a reflection box takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/FillInCard.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["FILL_IN_MAX_CHARS"],
    why: "the most characters a fill-in box takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/TaskCard.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["TASK_ANSWER_MAX_CHARS"],
    why: "the most characters a task's short answer takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/SourceCard.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["PROGRESS_LIMITS"],
    why: "the longest private note under a reading, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/memberWrites.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["courseProgressId"],
    why: "the id a person's row of ticks would have, worked out from the run and the uid, so the page's own store lays a note over the tick it is under; it reads nobody",
  },
  "src/features/courses/weekly/GroupSharedNotes.tsx -> src/lib/firestore/courseGroupSharedNotes.ts": {
    names: ["COURSE_GROUP_SHARED_NOTE_LIMITS"],
    why: "the longest note shared with a group, a number the box counts down from; \"See it as\" never draws the notes",
  },
  "src/components/ui/StarRating.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["RATING_MAX", "RATING_MIN"],
    why: "the fewest and the most stars a reading takes, two numbers the stars are drawn from; they read nobody",
  },
  "src/lib/courses/handIns/model.ts -> src/lib/firestore/courseExercises.ts": {
    names: ["EXERCISE_LIMITS", "TASK_ANSWER_MAX_CHARS"],
    why: "the longest answer a box and a task take, numbers a hand-in's own limits are built from; they read nobody",
  },
  "src/lib/events/reach.ts -> src/lib/firestore/users.ts": {
    names: ["canApproveEvent", "canDraftEvent"],
    why: "two permission rules of an account handed to them (the staff member's own, in the gate); they read nobody",
  },
  "src/lib/firebase/eligibility.ts -> src/lib/firestore/users.ts": {
    names: ["canCirculateWorksheet", "canDraftCourse", "isEligibleAdmissionsReviewer"],
    why: "three permission rules of an account handed to them (the staff member's own, in the gate); they read nobody",
  },
  "src/lib/firebase/session.ts -> src/lib/firestore/users.ts": {
    names: ["accountNameOf"],
    why: "the name an account document handed to it gives, for the signed-in staff member's own session; it reads nobody",
  },
  "src/lib/firestore/applicationEmails.ts -> src/lib/firestore/users.ts": {
    names: ["STATUS_LABELS"],
    why: "the words for each status a profile can name, a table of labels; it reads nobody",
  },
  "src/lib/firestore/courses.ts -> src/lib/firestore/events.ts": {
    names: ["sanitizeSignupForm"],
    why: "cleans the questions of a sign-up form handed to it, the form and never anybody's answers; it reads nobody",
  },
  "src/lib/courses/timeAnswer/model.ts -> src/lib/firestore/courseEnrolments.ts": {
    names: ["ENROLMENT_LIMITS", "isSessionKey", "orderedSessionKeys"],
    why: "the longest answer the time question takes, whether a key names a session, and the order sessions are listed in: the rule \"See it as\" answers the time question with, reading nobody",
  },
  "src/lib/courses/weekCopy.ts -> src/lib/firestore/courseEnrolments.ts": {
    names: ["ownGroupForWeek"],
    why: "which group's copy of a week a seat reads, worked out from a seat handed to it; it reads no seat itself, and \"See it as\" hands it none",
  },
  // ADDED with the course home in "See it as": the view's own words and limits, each a table or a pure rule.
  "src/features/courses/RunHomeView.tsx -> src/lib/firestore/courseAttendance.ts": {
    names: ["ATTENDANCE_STATUS_LABEL"],
    why: "the word for each mark a register can hold (Present, Late, ...), a table of labels the marks card names its boxes with; it reads no register",
  },
  "src/lib/courses/registerCorrection/pageWords.ts -> src/lib/firestore/courseAttendance.ts": {
    names: ["cameBy"],
    why: "whether a mark handed to it means the person came, a pure rule over one word; it reads no register",
  },
  "src/lib/courses/registerCover/pageModel.ts -> src/lib/firestore/courseAttendance.ts": {
    names: ["cameBy"],
    why: "whether a mark handed to it means the person came, a pure rule over one word; it reads no register",
  },
  "src/lib/courses/excused/model.ts -> src/lib/firestore/courseAttendance.ts": {
    names: ["cameBy"],
    why: "whether a mark handed to it means the person came, a pure rule over one word; it reads no register",
  },
  "src/lib/courses/excused/model.ts -> src/lib/firestore/courseExcusedRequests.ts": {
    names: ["EXCUSED_LIMITS"],
    why: "how many weeks one request to be excused may ask about, a table of limits; it reads nobody's request",
  },
  "src/features/courses/excused/AskForm.tsx -> src/lib/firestore/courseExcusedRequests.ts": {
    names: ["EXCUSED_LIMITS"],
    why: "the limits of the form that asks to be excused, which \"See it as\" never offers (it hands the home no answers); a table of limits, reading nobody",
  },
  "src/lib/firestore/courseExcusedRequests.ts -> src/lib/firestore/courseRequests.ts": {
    names: ["COURSE_REQUEST_STATUSES"],
    why: "the four states a request can be in, a list of words the store's own normaliser checks against; it reads nobody's request",
  },
  "src/lib/firestore/courseRequests.ts -> src/lib/firestore/courseAttendance.ts": {
    names: ["ATTENDANCE_STATUSES", "LATE_BY_MINUTES"],
    why: "the marks a register can hold and how late a Late line may say, lists the store's own normaliser checks against; it reads no register",
  },
  "src/features/courses/timeAnswer/TimeAnswerCard.tsx -> src/lib/firestore/courseEnrolments.ts": {
    names: ["ENROLMENT_LIMITS"],
    why: "the longest answer the time question's boxes take, a table of limits; it reads no seat",
  },
  "src/lib/audience/words.ts -> src/lib/firestore/users.ts": {
    names: ["TRACK_LABELS"],
    why: "the word for each track a profile can name (Technical, Governance), a table of labels Messages' words use; it reads no account",
  },
  // ADDED with the week editor's "See it as" on what is typed: the pieces a week's cards are worked out of, moved out
  // of the overview route (which the walk does not enter) into a module of their own, and the Save's own reader.
  "src/lib/courses/overviewWeek.ts -> src/lib/courses/feedback/readers.ts": {
    names: ["legacyRoleOf"],
    why: "who signs feedback given before pieces existed, worked out of a uid and the group's facilitators handed to it; a pure rule, and See it as hands it no feedback at all",
  },
  "src/lib/courses/feedback/model.ts -> src/lib/firestore/courseFeedback.ts": {
    names: ["feedbackIsClaimed"],
    why: "whether a piece of feedback handed to it is claimed for its email, a pure rule over two of its dates; it reads no feedback, and See it as hands it none",
  },
  "src/lib/courses/pairs/model.ts -> src/lib/firestore/coursePairs.ts": {
    names: ["MAX_PAIR_NUMBER", "isPairNumber"],
    why: "the highest number a pair can have and whether a value is one, a limit and a pure rule the Save's reader checks a week's blocks with; they read nobody's pair",
  },
};

/**
 * THE RULES "SEE IT AS" ASKS THAT LIVE BESIDE A PERSON'S READS: modules whose
 * other half reads a person's seat or register row for the member pages,
 * of which "See it as" takes only the named functions, each of which reads
 * nobody but the signed-in staff member. The walk records each and does not
 * enter it; its importers in the walk, and the names each takes, are exactly
 * these, both ways.
 */
const PINNED_RULES = {
  "src/features/courses/runAccess.ts": {
    importers: {
      "src/features/courses/seeItAs/open.ts": ["getRunAccess", "getSessionUser"],
      "src/lib/courses/seeItAs/reader.ts": ["canLearnWith"],
    },
    why: "the member pages' gate: the signed-in staff member's own access, read only to choose where Back to my view goes and never drawn, and its pure rule of who may learn, asked of a reader who is nobody",
  },
  "src/lib/courses/weekOne/door.ts": {
    importers: { "src/lib/courses/seeItAs/reader.ts": ["weekOneDoorForAPlace"] },
    why: "week 1's door, asked for a place with every personal step skipped: it reads the run, its forms and its week 1, and nobody's seat or application",
  },
  "src/lib/courses/placeNoGroup/door.ts": {
    importers: { "src/lib/courses/seeItAs/reader.ts": ["placeNoGroupDoorForAPlace"] },
    why: "the door for a place with no group yet on a course of a per-course term, asked for a place with every personal step skipped: it reads the terms and the run, and nobody's seat, row or application",
  },
  "src/lib/applications/handover/run.ts": {
    importers: {
      "src/lib/courses/programmeLead.ts": ["listTermsForHub"],
      "src/lib/applications/handover/runProgramme.ts": ["listForms"],
      "src/lib/crests/runs.ts": ["listForms"],
    },
    why: "the application forms and the programmes on them, which say who leads the programme or intake naming a run, its name and its crest; its reader of one person's seat is not called",
  },
  "src/lib/courses/predictions/taker.ts": {
    importers: { "src/lib/courses/predictions/view.ts": ["cardOpenTo", "weekPublishedTo"] },
    why: "the sealed predictions card's own clock, asked of a taker handed in: it reads the run's week and the group's sessions; its other half, who has a card, reads the caller's own seat and is not called",
  },
  "src/lib/applications/intakes/placing/intakeRun.ts": {
    importers: {
      "src/lib/courses/wordRuleOfRun.ts": ["runNamedByIntake"],
      "src/lib/courses/seeItAs/run.ts": ["runNamedByIntake", "runOpensWeeksWhenReady"],
      // ADDED with the week editor's "See it as" refusing a course no intake names.
      "src/app/api/courses/runs/[runId]/weeks/[weekId]/see-as/route.ts": ["intakeNamingRun"],
    },
    why: "whether an intake of a per-course term names the run, which decides the course's word rule (what a written answer's fewest and most stop), asked as the member's own page asks it, and, from See it as's run, which rule opens a week to somebody taking part, asked as the member's own page asks it (when the terms cannot be read, the combined forms alone), and whether the terms, read, name it, which This week goes by as on the member's own pages (a failed read keeps the calendar's week); and, from the route that draws a week as typed, the same question the week editor's page asks before it opens, so a course of the combined form is refused before the body is read: it reads every term and the programmes on them, and nobody's seat or application",
  },
  "src/lib/courses/registerAccess.ts": {
    importers: { "src/features/courses/guide/door.ts": ["displayNameOf"] },
    why: "a person's name as their user document gives it, a pure function the guide's door takes to name a group's facilitators; the module's readers of a seat and a register row are not called",
  },
  // ADDED with the course home in "See it as".
  "src/lib/courses/leaving.ts": {
    importers: { "src/lib/courses/seeItAs/home.ts": ["leaveClosedOf"] },
    why: "the leave rule's half that reads nothing: whether the run's last session is over and who facilitates which of its live groups, asked of the groups See it as read; its reader of a person's own row on the run's list (where their place came from) is not called",
  },
  // ADDED with the week editor's "See it as" on what is typed.
  "src/lib/courses/feedback/readers.ts": {
    importers: { "src/lib/courses/overviewWeek.ts": ["legacyRoleOf"] },
    why: "the readers of the feedback on a person's own work, of which the cards of a week take only the pure rule of who signs feedback given before pieces existed (a uid and the group's facilitators handed in); its readers of a person's feedback and of the names that sign it are not called",
  },
  "src/lib/courses/facilitatorGuide/access.ts": {
    importers: {
      "src/lib/courses/seeItAs/home.ts": ["facilitatorGuideReaderForGroup"],
      "src/lib/courses/facilitatorGuide/store.ts": ["writerLoads"],
    },
    why: "the facilitators' guide's doors: its door for a group asks the group's run and its course and no person; its other doors, which ask a signed-in person's own groups and standing, are not called, and the store takes only the pure rule of which places a writer loads",
  },
  // ADDED with the four choices drawn in "See it as" on an intake's course.
  "src/lib/courses/fourChoices/intake.ts": {
    importers: { "src/lib/courses/seeItAs/home.ts": ["joiningOnlineOffered", "readIntakeOfRun", "readSessionsMode"] },
    why: "whether an intake of a per-course term names the run and where that intake's sessions are held: it reads every term and the programmes on them, and the intake's settings, and nobody's seat; its other half, whether the caller's own place is on such a course (ownPlaceIsOnIntake), reads a person's seat and is not called",
  },
  "src/lib/courses/fourChoices/model.ts": {
    importers: { "src/lib/courses/seeItAs/home.ts": ["hasStarted", "roomOf", "sessionTag", "weekSessionOf", "whenOf"] },
    why: "the four choices' pure rules of one session, asked of the run and the groups See it as read: a group's session in a week, its instants, its room as a participant is told it, whether it has started and its tag; it reads nothing, and its other half, the card's week and the session a place is due at, takes a place's record handed in and is not called",
  },
};

/**
 * WHAT EACH MODULE THE PERSON HALF ENTERS READS, BY COLLECTION, with why:
 * the run, its weeks, its course, its groups, and the names of its staff.
 * Any other read, in any module the walk enters (but a person's store, whose
 * imports are held instead, and the stops), fails; and every entry here must
 * still be read there, or it is stale.
 */
const COLLECTION_READS = {
  "src/lib/courses/seeItAs/run.ts": {
    names: ["courseRuns", "courseGroups", "courses", "users"],
    why: "the run, its live groups and its course, and the names of its groups' facilitators, by uid, as a group's people read them",
  },
  "src/lib/courses/seeItAs/payload.ts": { names: ["courseRuns", "weeks"], why: "the run's weeks, for the week index and each week's own facts" },
  "src/lib/courses/groupResolve.ts": { names: ["courseRuns", "weeks", "courseGroups"], why: "a week as a group reads it: the run's own week, or the group's own copy of it" },
  "src/lib/courses/guide/load.ts": {
    names: ["courseRuns", "courses"],
    why:
      "the run's Start here and Glossary, stored on the run; and the course's time for work due the day before, read for Start " +
      "here's {due time} only when the page has not read the course already (See it as hands its own in): nothing of a person",
  },
  "src/lib/crests/load.ts": { names: ["courses"], why: "the crest a course carries beside its name" },
  "src/features/courses/guide/door.ts": { names: ["users"], why: "the first names of a group's facilitators, as the group's own people read them" },
  "src/lib/courses/explainers/readers.ts": {
    names: ["users"],
    why: "the names of the committee members who give a session's explainer, as the team's own card names them; See it as's facts carry its minutes and topic",
  },
  "src/lib/courses/programmeLead.ts": { names: ["users"], why: "the first name of the lead of the programme or intake naming the run" },
  "src/lib/firebase/session.ts": { names: ["users", "collaborators"], why: "the signed-in staff member's own account, to know who is asking" },
  // ADDED with the week editor's "See it as" on what is typed.
  "src/lib/courses/weekEdit/gate.ts": {
    names: ["courseRuns", "weeks", "courses"],
    why: "the run, the week the editor has open and the course's day-before time, as every route the editor calls reads them, to lay the week as typed over the week as stored",
  },
};

/**
 * A READ WHOSE COLLECTION THE GUARD CANNOT NAME, by the module and the words
 * it is written in, with the collection those words name and why. The words
 * are checked to still name that collection.
 */
const UNREADABLE_READS = {
  // ADDED with the course home in "See it as".
  "src/lib/courses/facilitatorGuide/store.ts": {
    tokens: ["COURSE_FACILITATOR_GUIDE_COLLECTION"],
    names: { COURSE_FACILITATOR_GUIDE_COLLECTION: ["src/lib/firestore/courseFacilitatorGuide.ts", "courseFacilitatorGuide"] },
    why: "the course's facilitator guide, by the collection's own constant: which of its weeks have something loaded, classified nobody's above",
  },
  "src/lib/courses/explainers/readers.ts": {
    tokens: ["COURSE_EXPLAINERS_COLLECTION"],
    names: { COURSE_EXPLAINERS_COLLECTION: ["src/lib/firestore/courseExplainers.ts", "courseExplainers"] },
    why: "the run's scheduled explainers, by the collection's own constant: the team's schedule, classified nobody's above",
  },
};

/**
 * A MODULE THE PERSON HALF ENTERS THAT SENDS A REQUEST, with why. None: a
 * request from the server could carry the staff member's own session to a
 * route that reads as its caller. Checked both ways.
 */
const SERVER_REQUESTS = {};

/** The overview route's pieces "See it as" builds its page from: each pure, none reads anybody. */
/**
 * CHANGED ON PURPOSE: `NO_OWN_WORK`, `thisWeekCourseOf` and `weekEntryFacts`
 * moved, word for word, out of the route into `src/lib/courses/overviewWeek.ts`
 * (with the pieces they are made of), which the walk now enters and reads like
 * any other module: so they are no longer taken from the route, and no longer
 * pinned here.
 */
const OVERVIEW_PIECES = new Set([
  "beforeGroupsPayloadOf",
  "displayNameOf",
  "groupCardsFor",
  "groupWithNoFacts",
  "openToParticipants",
  "placeNoGroupPayloadOf",
  "shutWeeksEmptied",
  "weekIndexOf",
  "weekScheduleOf",
]);

/**
 * THE ROUTE THAT DRAWS A WEEK AS TYPED for the week editor's "See it as": it
 * reads and answers and writes nothing, and is walked with the pages, the
 * feature and the reader, so nothing it reaches reads anybody's.
 */
const SEE_AS_ROUTE = "src/app/api/courses/runs/[runId]/weeks/[weekId]/see-as/route.ts";

const SEE_AS_TREE = join(SRC, "app", "(app)", "see-as");
const SEE_AS_FEATURE = join(SRC, "features", "courses", "seeItAs");
const SEE_AS_LIB = join(SRC, "lib", "courses", "seeItAs");

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full));
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out.sort();
}

/** A module's code with comments gone and its strings kept: what a send or a directive is looked for in. */
const codeOf = (source) => stripComments(source);
/** A module's code with comments and string bodies gone. */
const bareCodeOf = (source) => stripSource(source, { keepStrings: false });

function sendsIn(source) {
  const code = codeOf(source);
  const found = SENDS.filter(([, pattern]) => pattern.test(code)).map(([kind]) => kind);
  if (/<form\b/.test(code) && !/\bpreventDefault\s*\(/.test(code)) found.push(FORM_SENT);
  const held = [...heldNames(code)];
  const typed = (expression) =>
    /\b(?:event|e)\.(?:currentTarget|target)\.value\b/.test(expression) || held.some((name) => new RegExp(`\\b${name}\\b`).test(expression));
  if (addressesIn(code).some(typed)) found.push(TYPED_ADDRESS);
  return found;
}

/** What the live provider's write modules do, read as before: a request, or a write from the Firebase client. */
function writesIn(source) {
  const code = bareCodeOf(source);
  const found = sendsIn(source);
  if (/\b(?:setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\s*\(/.test(code)) found.push("a database write");
  return found;
}

/**
 * Every value import of a module: its specifier and the names it takes
 * ("default", "*" for a namespace, a re-export of everything, a dynamic or a
 * bare import). Type-only imports carry nothing and are left out, as the walk
 * leaves them out.
 */
function importsOf(source) {
  const clean = stripComments(source);
  const out = [];
  // The walk's own rule for where a statement ends (`FROM_STATEMENT`), so a type alias with no semicolon hides nothing under it.
  for (const [, read, specifier] of clean.matchAll(FROM_STATEMENT)) {
    const statement = read.trimStart();
    if (/^(?:import|export)\s+type\b/.test(statement)) continue;
    const names = [];
    const open = statement.indexOf("{");
    const close = statement.lastIndexOf("}");
    const head = (open === -1 ? statement.slice(0, statement.lastIndexOf("from")) : statement.slice(0, open)).replace(/^(?:import|export)\s*/, "");
    if (/\*/.test(head)) names.push("*");
    else if (/^[A-Za-z_$][\w$]*/.test(head.trim())) names.push("default");
    if (open !== -1 && close > open) {
      for (const part of statement.slice(open + 1, close).split(",")) {
        const name = part.trim();
        if (!name || /^type\s/.test(name)) continue;
        names.push(name.split(/\s+as\s+/)[0].trim());
      }
    }
    if (names.length === 0) continue; // `import {} from`, or every name a type: erased
    out.push({ specifier, names });
  }
  for (const [, specifier] of clean.matchAll(/(?:^|\n)[ \t]*import\s*["']([^"']+)["']/g)) out.push({ specifier, names: ["*"] });
  for (const [, specifier] of clean.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push({ specifier, names: ["*"] });
  return out;
}

/**
 * Every collection a module reads by name: the argument of each
 * `.collection(` and `.collectionGroup(`, and the first segment of a
 * `.doc("a/b")` path. A quoted name (a template literal with no `${}` too) is
 * `{ name }`; anything else is `{ name: null, token }`, a read the guard
 * cannot name. A `.doc(` with no path in it (an id in a collection already
 * named) is no read of its own.
 */
function readsIn(source) {
  const code = codeOf(source);
  const out = [];
  for (const [, arg] of code.matchAll(/\.(?:collection|collectionGroup)\s*\(\s*([^),]*)/g)) {
    const literal = /^(["'`])([\w-]+)\1$/.exec(arg.trim());
    out.push(literal ? { name: literal[2] } : { name: null, token: arg.trim() });
  }
  for (const [, , path] of code.matchAll(/\.doc\s*\(\s*(["'`])([^"'`]*\/[^"'`]*)\1/g)) {
    const first = path.split("/")[0];
    out.push(/^[\w-]+$/.test(first) ? { name: first } : { name: null, token: path });
  }
  // A document read by a path the guard cannot see: the path in a variable.
  for (const [, arg] of code.matchAll(/\b(?:db|getAdminDb\(\)\??)\.doc\s*\(\s*([^),]*)/g)) {
    if (!/^["'`]/.test(arg.trim())) out.push({ name: null, token: arg.trim() || "db.doc()" });
  }
  // References nobody named: every collection, or every document under one.
  for (const [, which] of code.matchAll(/\.(listCollections|listDocuments)\s*\(/g)) out.push({ name: null, token: which });
  return out;
}

const merged = (walks) => {
  const reached = new Map();
  const packages = new Map();
  for (const { reached: one, packages: theirs } of walks.values()) {
    for (const [file, chain] of one) if (!reached.has(file)) reached.set(file, chain);
    for (const [specifier, chain] of theirs) if (!packages.has(specifier)) packages.set(specifier, chain);
  }
  return { reached, packages };
};

const chainWords = (chain) => chain.map(repoPath).join(" > ");

/** The entries the pages' graph starts from: the pages, their own modules, the seam and the member's week page. */
const PAGE_ENTRIES = () => [
  ...filesUnder(SEE_AS_TREE),
  ...filesUnder(SEE_AS_FEATURE),
  abs(SEAM),
  join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"),
  // The course home's view, which "See it as" draws as the home: every card on it.
  abs(RUN_HOME_VIEW),
];

/** Everything the pages reach, and of that what runs in the browser, with the packages each part imports. */
function pagesGraph(overrides = new Map()) {
  const entries = PAGE_ENTRIES();
  const all = walkEachFrom(entries, { overrides });
  const { reached, packages } = merged(all.walks);
  const clientEntries = [...reached.keys()].filter((file) => isClientModule(all.sources.get(file) ?? ""));
  const browser = walkEachFrom(clientEntries, { overrides });
  const client = merged(browser.walks);
  return {
    entries,
    sources: all.sources,
    // A specifier that resolves to nothing, and one that resolves to a file the walk does not read: both reported.
    unresolved: [...all.unresolved, ...all.unread, ...browser.unresolved, ...browser.unread],
    reached,
    packages,
    client: client.reached,
    clientPackages: client.packages,
  };
}

/** What the browser half of the pages could send or read, each with the chain that reaches it. */
function browserFindings(graph) {
  const found = [];
  for (const [specifier, chain] of graph.clientPackages) {
    if (SENDING_PACKAGES.test(specifier)) found.push(`${specifier}, imported by ${chainWords(chain)}`);
  }
  for (const [file, chain] of graph.client) {
    const path = repoPath(file);
    if (CLIENT_HANDLES[path]) found.push(`${path} (${CLIENT_HANDLES[path]}), reached by ${chainWords(chain)}`);
    const allowed = SEND_EXCEPTIONS[path]?.kinds ?? [];
    const kinds = sendsIn(graph.sources.get(file) ?? "").filter((kind) => !allowed.includes(kind));
    if (kinds.length > 0) found.push(`${path} (${kinds.join(", ")}), reached by ${chainWords(chain)}`);
  }
  return found;
}

/** Any module the pages reach, server or browser, that carries a server action. */
function serverActionFindings(graph) {
  const found = [];
  for (const [file, chain] of new Map([...graph.reached, ...graph.client])) {
    if (USE_SERVER.test(codeOf(graph.sources.get(file) ?? ""))) found.push(`${repoPath(file)} carries "use server", reached by ${chainWords(chain)}`);
  }
  return found;
}

/** The live provider and its write modules, wherever the pages meet them. */
function liveWriteFindings(graph) {
  const forbidden = new Set([LIVE_PROVIDER, ...Object.keys(WRITE_MODULES)]);
  const found = [];
  for (const [file, chain] of new Map([...graph.reached, ...graph.client])) {
    if (forbidden.has(repoPath(file))) found.push(`${repoPath(file)}, reached by ${chainWords(chain)}`);
  }
  return found;
}

/**
 * The pages, the feature and the reader walked together with everything they
 * import, the overview route and the pinned rules recorded and not
 * entered (their imports are pinned instead); then every import edge out of
 * every module reached, read for the names it takes.
 */
function personGraph(overrides = new Map()) {
  const entries = [...filesUnder(SEE_AS_TREE), ...filesUnder(SEE_AS_FEATURE), ...filesUnder(SEE_AS_LIB), abs(SEE_AS_ROUTE)];
  const stops = new Set([abs(OVERVIEW_ROUTE), ...Object.keys(PINNED_RULES).map(abs)]);
  const walked = walkEachFrom(entries, { overrides, stopAt: (file) => stops.has(file) });
  const { reached } = merged(walked.walks);
  const edges = [];
  const reads = [];
  const unreadable = [];
  const unresolved = [...walked.unresolved, ...walked.unread];
  for (const [file, chain] of reached) {
    if (stops.has(file)) continue;
    const source = walked.sources.get(file) ?? "";
    const code = codeOf(source);
    // A person's store is held by its imports (`PURE_IMPORTS`); every other module entered is read for what it reads.
    if (!PER_PERSON[repoPath(file)]) for (const read of readsIn(source)) reads.push({ from: repoPath(file), ...read, chain });
    if (/\bimport\s*\(\s*(?!["'])/.test(code)) unreadable.push(`${repoPath(file)} (a dynamic import the walk cannot read), reached by ${chainWords(chain)}`);
    // A call of a route's handler; the one route walked declares its own (`function POST(`), which is not a call.
    if (/(?<!\bfunction\s+)\b(?:GET|POST|PUT|PATCH|DELETE)\s*\(/.test(code)) unreadable.push(`${repoPath(file)} (calls a route's handler), reached by ${chainWords(chain)}`);
    if (/\bfetch\b/.test(code) && !SERVER_REQUESTS[repoPath(file)]) unreadable.push(`${repoPath(file)} (a request from the server, as whoever the page is drawn for), reached by ${chainWords(chain)}`);
    for (const { specifier, names } of importsOf(source)) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
      if (/\.(css|scss|json|png|svg|md)$/i.test(specifier)) continue;
      const target = resolveSpecifier(specifier, file);
      if (!target) {
        unresolved.push(`${repoPath(file)} -> ${specifier}`);
        continue;
      }
      edges.push({ from: repoPath(file), to: repoPath(target), names, chain });
    }
  }
  return { entries, reached, edges, reads, unreadable, unresolved };
}

/** Every import of a person's store, of the overview route or of a pinned rule that is not pinned. */
function personFindings(graph) {
  const found = [];
  for (const edge of graph.edges) {
    const at = `${edge.from} takes ${edge.names.join(", ")} from ${edge.to}, reached by ${chainWords(edge.chain)}`;
    if (PER_PERSON[edge.to]) {
      const pure = PURE_IMPORTS[`${edge.from} -> ${edge.to}`];
      if (!pure || edge.names.some((name) => !pure.names.includes(name))) found.push(`${at} (${PER_PERSON[edge.to]})`);
    }
    if (PINNED_RULES[edge.to]) {
      const allowed = PINNED_RULES[edge.to].importers[edge.from];
      if (!allowed || edge.names.some((name) => !allowed.includes(name))) found.push(`${at} (a rule whose other half reads a person's seat or register: pinned)`);
    }
    if (edge.to === OVERVIEW_ROUTE && edge.names.some((name) => !OVERVIEW_PIECES.has(name))) found.push(`${at} (the overview route's own reads)`);
    if (edge.to !== OVERVIEW_ROUTE && /^src\/app\/api\/.*\/route\.tsx?$/.test(edge.to)) found.push(`${at} (another route, whose handler reads as its caller)`);
  }
  for (const read of graph.reads) {
    const at = `${read.from} reads ${read.name ?? `by ${read.token}`}, reached by ${chainWords(read.chain)}`;
    if (read.name !== null) {
      if (!(COLLECTION_READS[read.from]?.names ?? []).includes(read.name)) found.push(`${at} (a collection read not listed for this module)`);
    } else if (!(UNREADABLE_READS[read.from]?.tokens ?? []).includes(read.token)) {
      found.push(`${at} (a read the guard cannot name)`);
    }
  }
  // A person's store, a pinned rule or a route the walk reached that no import read here points at: the two readings disagree.
  // The route walked from (`SEE_AS_ROUTE`) is where the walk starts, never reached by an import.
  const pointedAt = new Set(graph.edges.map((edge) => edge.to));
  for (const [file, chain] of graph.reached) {
    const path = repoPath(file);
    if (graph.entries.includes(file)) continue;
    const watched = PER_PERSON[path] || PINNED_RULES[path] || /^src\/app\/api\/.*\/route\.tsx?$/.test(path);
    if (watched && !pointedAt.has(path)) found.push(`${path} is reached by ${chainWords(chain)}, and no import read here points at it`);
  }
  found.push(...graph.unreadable);
  return found;
}

// ---------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------

describe("a \"See it as\" page reaches nothing that sends or reads", () => {
  const graph = pagesGraph();

  test("the walk is reading: it starts from the pages and the seam, and reaches the member's week page", () => {
    assert.ok(graph.entries.length >= 1, "nothing to walk from");
    assert.ok(
      [...graph.client.keys()].map(repoPath).includes("src/features/courses/weekBlocks/BlockWeek.tsx"),
      "the walk does not reach the member's week page, which every \"See it as\" week page draws",
    );
    assert.ok(graph.client.size > 40, `only ${graph.client.size} modules reached in the browser: the walk is not reading`);
    assert.ok(graph.clientPackages.has("react"), "the browser half imports no package at all: the walk is not reading its packages");
    assert.deepEqual(graph.unresolved, [], "a specifier the walk cannot resolve is a module it cannot read");
  });

  test("nothing in the browser imports the Firebase client or the Admin SDK, reaches the app's client handle, or sends", () => {
    assert.deepEqual(
      browserFindings(graph),
      [],
      "a \"See it as\" page reaches something that can send or read. Put a write behind MemberWrites, in a module only the live provider imports.",
    );
  });

  test("no module the pages reach, server or browser, carries a server action", () => {
    assert.deepEqual(serverActionFindings(graph), []);
  });

  test("neither the live provider nor any module it writes through is reached, at any depth", () => {
    assert.deepEqual(liveWriteFindings(graph), []);
  });
});

describe("the writes live in one place, both ways", () => {
  const read = (path) => readFileSync(abs(path), "utf8");

  test("every listed module still writes, and says what", () => {
    for (const [file, why] of Object.entries(WRITE_MODULES)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist`);
      const imports = importsOf(read(file)).map((each) => each.specifier);
      // A module that writes through another listed write module (the request pages' one sender) writes.
      const throughListed = imports.some((specifier) => {
        const target = resolveSpecifier(specifier, abs(file));
        return target !== null && target !== abs(file) && WRITE_MODULES[repoPath(target)] !== undefined;
      });
      const writes =
        writesIn(read(file)).length > 0 || throughListed || imports.some((specifier) => SENDING_PACKAGES.test(specifier) || specifier === "@/lib/firebase/client");
      assert.ok(writes, `${file} is listed as where a write lives and no longer writes: take it off the list`);
      assert.ok(why.length > 40, `${file} needs its reason`);
    }
  });

  test("the one exception to what the browser half fails on is still reached, still does it, and says why", () => {
    const graph = pagesGraph();
    for (const [file, { kinds, why }] of Object.entries(SEND_EXCEPTIONS)) {
      assert.ok([...graph.client.keys()].map(repoPath).includes(file), `${file} is no longer reached in the browser: take it off`);
      const found = sendsIn(readFileSync(abs(file), "utf8"));
      for (const kind of kinds) assert.ok(found.includes(kind), `${file} no longer does ${kind}: take it off`);
      assert.ok(why.length > 40, file);
    }
  });

  test("every listed client handle exists, and the package rule names the Firebase client and the Admin SDK", () => {
    for (const [file, why] of Object.entries(CLIENT_HANDLES)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist`);
      assert.ok(importsOf(read(file)).some((each) => SENDING_PACKAGES.test(each.specifier)), `${file} no longer imports the Firebase client`);
      assert.ok(why.length > 30, file);
    }
    for (const specifier of ["firebase/firestore", "firebase/storage", "firebase/auth", "firebase/app", "@firebase/firestore", "firebase-admin/firestore"]) {
      assert.match(specifier, SENDING_PACKAGES, specifier);
    }
    for (const specifier of ["react", "next/link", "marked"]) assert.doesNotMatch(specifier, SENDING_PACKAGES, specifier);
  });

  test("the live provider draws its writes from exactly the listed modules", () => {
    const code = stripSource(read(LIVE_PROVIDER), { keepStrings: true });
    const local = [...code.matchAll(/\bfrom\s*"(\.[^"]+)"/g)]
      .map(([, specifier]) => specifier)
      .filter((specifier) => specifier !== "./memberWrites")
      .map((specifier) => join("src/features/courses", specifier).split("\\").join("/"));
    const resolved = local.map((path) => [`${path}.ts`, `${path}.tsx`].find((candidate) => existsSync(abs(candidate))) ?? path).sort();
    assert.deepEqual(resolved, Object.keys(WRITE_MODULES).sort());
    assert.match(code, /keeps: true,/, "the live provider keeps what is written");
  });

  test("the seam itself imports no write, and \"See it as\" keeps nothing", () => {
    const code = stripSource(read(SEAM), { keepStrings: true });
    assert.deepEqual(writesIn(read(SEAM)), []);
    for (const file of Object.keys(WRITE_MODULES)) {
      const name = file.split("/").pop().replace(/\.tsx?$/, "");
      // A type alone is erased; anything else would put the write in the page.
      for (const [, statement] of code.matchAll(new RegExp(`(import[^;]*from\\s*"[^"]*/${name}")`, "g"))) {
        assert.match(statement, /^import type\b/, `the seam takes a value from ${file}`);
      }
    }
    assert.match(code, /keeps: false,/, "\"See it as\" says it keeps nothing");
  });

  test("no session changes: nothing in \"See it as\" signs in, sets a cookie or marks a view-as session", () => {
    for (const file of [...filesUnder(SEE_AS_TREE), ...filesUnder(SEE_AS_FEATURE), ...filesUnder(SEE_AS_LIB)]) {
      const code = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
      assert.doesNotMatch(
        code,
        /createCustomToken|signInWith|\bcookies\(\)\.set|cookies\(\)\.delete|__impersonator|setImpersonator|clearSessionCookie/,
        `${repoPath(file)} touches the session`,
      );
    }
  });
});

describe("nothing of a real person: the pages, the feature and the reader read and import nothing of anybody's, at any depth", () => {
  const graph = personGraph();

  test("the walk is reading: it enters the pages, the member's week page and the reader, and resolves every import", () => {
    const paths = new Set([...graph.reached.keys()].map(repoPath));
    for (const path of ["src/features/courses/weekBlocks/BlockWeek.tsx", "src/lib/courses/seeItAs/payload.ts", OVERVIEW_ROUTE, OVERVIEW_WEEK, SEE_AS_ROUTE, TYPED_VIEW, ...Object.keys(PINNED_RULES)]) {
      assert.ok(paths.has(path), `the walk does not reach ${path}`);
    }
    assert.ok(graph.edges.length > 300, `only ${graph.edges.length} imports read: the walk is not reading`);
    assert.deepEqual(graph.unresolved, []);
  });

  test("every module under src/lib/firestore/ is classified a person's or nobody's, with why, both ways", () => {
    const folder = join(SRC, "lib", "firestore");
    const onDisk = filesUnder(folder).map(repoPath);
    assert.ok(onDisk.length > 50, `only ${onDisk.length} store modules found`);
    assert.deepEqual(onDisk.filter((file) => !STORE_MODULES[file]), [], "a store module nobody has classified: say here whether it holds something of a person, and why");
    assert.deepEqual(Object.keys(STORE_MODULES).filter((file) => !onDisk.includes(file)), [], "a classified store module that is gone: take it off");
    for (const [file, [kind, why]] of Object.entries(STORE_MODULES)) {
      assert.ok(kind === PERSON || kind === NOBODYS, `${file}: ${kind} is neither`);
      assert.ok(why.length > 15, `${file} needs its reason`);
    }
    for (const [file, why] of Object.entries(PERSON_READERS)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist: list the module that reads it now`);
      assert.ok(why.length > 20, `${file} needs its reason`);
    }
  });

  test("no module anywhere below imports a person's store or reader, but for the listed pure names; the overview route and the pinned rules only as pinned", () => {
    assert.deepEqual(personFindings(graph), []);
  });

  test("every collection read below is listed for the module that reads it, and every listed read is still made: none is stale", () => {
    assert.ok(graph.reads.length >= 10, `only ${graph.reads.length} reads found: the guard is not reading them`);
    for (const [module, { names, why }] of Object.entries(COLLECTION_READS)) {
      assert.ok(why.length > 30, `${module} needs its reason`);
      const made = graph.reads.filter((read) => read.from === module && read.name !== null).map((read) => read.name);
      assert.deepEqual([...new Set(made)].sort(), [...names].sort(), `${module}: no longer reads exactly these; mend or delete the entry`);
    }
    for (const [module, { tokens, names, why }] of Object.entries(UNREADABLE_READS)) {
      assert.ok(why.length > 30, `${module} needs its reason`);
      const made = graph.reads.filter((read) => read.from === module && read.name === null).map((read) => read.token);
      assert.deepEqual([...new Set(made)].sort(), [...tokens].sort(), `${module}: no longer reads by exactly these words`);
      // Each such word still names the collection it is listed as, and that collection's module is nobody's.
      for (const token of tokens) {
        const [home, collection] = names[token];
        assert.match(readFileSync(abs(home), "utf8"), new RegExp(`export const ${token} = "${collection}";`), `${token} no longer names ${collection}`);
        assert.equal(STORE_MODULES[home]?.[0], NOBODYS, `${home} is not classified nobody's`);
      }
    }
  });

  test("every module listed as sending a request from the server is still reached and still sends, with why", () => {
    const reached = new Set([...graph.reached.keys()].map(repoPath));
    for (const [file, why] of Object.entries(SERVER_REQUESTS)) {
      assert.ok(reached.has(file), `${file} is no longer reached: take it off`);
      assert.match(codeOf(readFileSync(abs(file), "utf8")), /\bfetch\b/, `${file} no longer sends a request: take it off`);
      assert.ok(why.length > 40, `${file} needs its reason`);
    }
  });

  test("nothing the see-as server path reaches calls another route's handler, imports one, or imports what the walk cannot read", () => {
    const handlers = personFindings(graph).filter((line) => /route's handler|another route|dynamic import/.test(line));
    assert.deepEqual(handlers, []);
    assert.deepEqual(graph.unreadable, []);
  });

  test("every pure import, and every pinned name of a rule, is still taken, exactly: none is stale", () => {
    for (const [key, { names, why }] of Object.entries(PURE_IMPORTS)) {
      const [from, to] = key.split(" -> ");
      assert.ok(PER_PERSON[to], `${key}: ${to} is not a listed store`);
      assert.ok(why.length > 40, `${key} needs its reason`);
      const taken = graph.edges.filter((edge) => edge.from === from && edge.to === to).flatMap((edge) => edge.names);
      assert.deepEqual([...new Set(taken)].sort(), [...names].sort(), `${key}: the walk no longer takes exactly these names; mend or delete the entry`);
    }
    for (const [module, { importers, why }] of Object.entries(PINNED_RULES)) {
      assert.ok(why.length > 40, `${module} needs its reason`);
      for (const [from, names] of Object.entries(importers)) {
        const taken = graph.edges.filter((edge) => edge.from === from && edge.to === module).flatMap((edge) => edge.names);
        assert.deepEqual([...new Set(taken)].sort(), [...names].sort(), `${from}: no longer takes exactly these names from ${module}`);
      }
    }
    const pieces = graph.edges.filter((edge) => edge.to === OVERVIEW_ROUTE).flatMap((edge) => edge.names);
    assert.deepEqual([...new Set(pieces)].sort(), [...OVERVIEW_PIECES].sort(), "a pinned piece of the overview route is no longer taken");
  });
});

// ---------------------------------------------------------------------------
// Every card that asks the seam is drawn under a provider
// ---------------------------------------------------------------------------

/**
 * EACH MODULE THAT DRAWS A PROVIDER, with what it wraps in it: the live writes
 * (`memberWritesLive.tsx`), or "See it as"'s writes held in the page. A
 * module is read as drawing one when it imports one, so each is listed and
 * read by a person: a module that imports a provider and draws a card outside
 * it would pass. Checked both ways against the tree.
 */
const DRAWS_A_PROVIDER = {
  "src/features/courses/WeekView.tsx": "the member's own week page, drawn whole inside the live writes",
  "src/features/courses/RunHome.tsx": "the course home: its view, every card on it, inside the live writes",
  "src/app/(app)/dashboard/HomeProgramme.tsx": "Home's card for the next session, inside the live writes",
  "src/app/(app)/learn/[runId]/another-session/page.tsx": "going to another session: the person's waiting visit and their own requests, the page whole inside the live writes",
  "src/app/(app)/learn/[runId]/change-group/page.tsx": "changing group for good: the person's waiting move and their own requests, the page whole inside the live writes",
  "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/attendance/page.tsx":
    "the Attendance tab: a group's shared notes inside the live writes",
  "src/features/courses/seeItAs/SeeAsWeek.tsx": "a week in See it as, inside writes held in the page",
  "src/features/courses/seeItAs/SeeAsHome.tsx": "the course home in See it as: its view, every card on it, inside writes held in the page",
  "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/sessions/page.tsx":
    "an intake's Sessions tab: a group's shared notes inside the live writes, as on the Attendance tab",
  "src/app/(app)/learn/[runId]/miss/page.tsx": "missing a week on an intake's course: the session's choices and today's Can't make it, the page whole inside the live writes",
  "src/app/(app)/learn/[runId]/sessions/page.tsx": "Your sessions on an intake's course: each week and the four choices for a week to come, the page whole inside the live writes",
};

/**
 * EACH MODULE THAT DRAWS THE MEMBER'S CARDS SHUT, with no provider and none
 * needed: every card it draws is handed `canWrite={false}`, so nothing on it
 * can be written. The walk up stops there. Checked both ways: it still draws a
 * card that asks the seam, and hands `canWrite` nothing but false.
 */
const DRAWS_THEM_SHUT = {
  "src/features/applications/weeks/edit/WeekBlockView.tsx":
    "the Weeks tab's own week: each block drawn as a member would see it, every box shut (`canWrite={false}`, no row, nobody's), so staff read it and nothing on it is written",
};

/**
 * EACH MODULE THAT DRAWS THE MEMBER'S CARDS INERT, with no provider above
 * them, on purpose: the week editor draws a block as a participant meets it,
 * with the member's own card inside a page element carrying `inert`, so
 * nothing in it can be focused, typed or pressed, and with no provider above
 * it the seam refuses every write and sends nothing (`memberWrites.tsx`). The
 * walk up stops there. Held by what each file DRAWS, not by its name
 * (`inertFindings`): every card in it that asks the seam is drawn as an
 * element inside a page element whose `inert` is always on (bare, or
 * `{true}`), it is used in no other way, and the file imports no provider.
 * Checked both ways: a listed file that no longer draws such a card must come
 * off, and a file anywhere that draws one inert and is not listed is a finding.
 *
 * ONE LINE PER ENTRY: a kind that stops drawing the member's card and draws
 * its own comes off by deleting its line, and nothing else here changes. The
 * kind that draws the Weeks tab's own view (`kinds/other.tsx`) is not listed:
 * that view draws its cards shut (`DRAWS_THEM_SHUT`) and the walk stops there.
 */
const DRAWN_INERT = {
  "src/features/courses/weekEditor/kinds/reading.tsx": "the week editor's reading: its own card, with the member's reading title (SourceTitle, from the module of the member's card, which asks the seam) inside an inert element under no provider, so nothing is ticked, rated or sent",
};

/** A provider, as a module that draws one imports it. */
const IMPORTS_A_PROVIDER = /\bfrom\s*["'][^"']*\/memberWritesLive["']|\bimport\s*\{[^}]*\b(?:SeeAsWrites|MemberWritesProvider)\b[^}]*\}\s*from\s*["'][^"']*\/memberWrites["']/;

/** Every module under `src`, as read from disk, or as a self-test puts it back in memory. */
function sourcesWith(overrides = new Map()) {
  const text = new Map(filesUnder(SRC).map((file) => [file, readFileSync(file, "utf8")]));
  for (const [file, source] of overrides) text.set(file, source);
  return text;
}

/** The modules that ask the seam for a write: every card that writes, outside the seam itself. */
const askersIn = (text) => [...text.keys()].filter((file) => file !== abs(SEAM) && /\buseMemberWrites\s*\(/.test(codeOf(text.get(file) ?? "")));

/** Whether a module draws a provider, as it imports one. */
const drawsProviderIn = (text, file) => file !== abs(LIVE_PROVIDER) && file !== abs(SEAM) && IMPORTS_A_PROVIDER.test(codeOf(text.get(file) ?? ""));

/**
 * Up from every card that asks the seam, through every module that imports
 * it, stopping at a module that draws a provider, draws the cards shut or is
 * listed as drawing them inert: each page or layout reached, and each module
 * nothing imports, is a card drawn with no provider above it (`found`). Also
 * what the walk could not place. `unguarded` is every module the walk went
 * through: a card that asks the seam, or a module that draws one with nothing
 * between, so drawing one of them is drawing such a card.
 */
function walkUp(text, inert) {
  const askers = askersIn(text);
  const { reached, unresolved, unread } = importersOf(askers);
  // An import the reverse walk cannot place, from a module on the way up: anywhere else in the tree it is no card's.
  const onTheWay = (line) => reached.has(join(ROOT, line.split(" -> ")[0]));
  const found = [...unresolved, ...unread].filter(onTheWay);
  const importers = new Map();
  for (const [file] of reached) {
    for (const { specifier } of importsOf(text.get(file) ?? "")) {
      const target = specifier.startsWith(".") || specifier.startsWith("@/") ? resolveSpecifier(specifier, file) : null;
      if (target && reached.has(target)) importers.set(target, [...(importers.get(target) ?? []), file]);
    }
  }
  const seen = new Set();
  const unguarded = new Set();
  const queue = [...askers];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (drawsProviderIn(text, file) || DRAWS_THEM_SHUT[repoPath(file)] || Object.hasOwn(inert, repoPath(file))) continue;
    unguarded.add(file);
    const above = importers.get(file) ?? [];
    const route = /\/(?:page|layout)\.tsx?$/.test(file);
    if (route || above.length === 0) found.push(`${repoPath(file)} draws ${repoPath(reached.get(file)?.at(-1) ?? file)} with no provider above it`);
    queue.push(...above);
  }
  return { found, unguarded };
}

/** Every card drawn with no provider above it, and what the walk could not place. */
function providerFindings(overrides = new Map(), inert = DRAWN_INERT) {
  return walkUp(sourcesWith(overrides), inert).found;
}

/** The names one `import` statement binds: its default, its namespace and each named import, as the module calls them. None for `import type`. */
function boundNames(statement) {
  const head = statement.trimStart();
  if (!/^import\b/.test(head) || /^import\s+type\b/.test(head)) return [];
  const clause = head.replace(/^import\s*/, "").replace(/\s*\bfrom\s*["'][^"']+["']$/, "").trim();
  const names = [];
  const namespace = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(clause);
  if (namespace) names.push(namespace[1]);
  const plain = /^([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause);
  if (plain) names.push(plain[1]);
  for (const part of /\{([^}]*)\}/.exec(clause)?.[1].split(",") ?? []) {
    const name = part.trim();
    if (name && !/^type\s/.test(name)) names.push(name.split(/\s+as\s+/).at(-1).trim());
  }
  return names;
}

/**
 * The cards a module takes that ask the seam (each import of an `unguarded`
 * module), by the names it binds them to; and each such module it hands on
 * (`export ... from`), which the guard cannot follow.
 */
function cardsTakenBy(code, file, unguarded) {
  const names = new Set();
  const handedOn = [];
  for (const [, statement, specifier] of code.matchAll(FROM_STATEMENT)) {
    const target = specifier.startsWith(".") || specifier.startsWith("@/") ? resolveSpecifier(specifier, file) : null;
    if (!target || !unguarded.has(target)) continue;
    if (/^\s*export\b/.test(statement)) handedOn.push(specifier);
    for (const name of boundNames(statement)) names.add(name);
  }
  return { names, handedOn };
}

/** A module's code with its import statements blanked, every other character where it was: what its elements are read from. */
const withoutImports = (code) => code.replace(FROM_STATEMENT, (statement) => statement.replace(/[^\n]/g, " "));

/** Whether a `<` at `at` opens an element: JSX follows one of these, or `return`, with only white space between. */
function opensAnElement(code, at) {
  let back = at - 1;
  while (back >= 0 && /\s/.test(code[back])) back -= 1;
  return back < 0 || "(>{}?:,=&|;".includes(code[back]) || /\breturn$/.test(code.slice(Math.max(0, back - 6), back + 1));
}

/** The index of the `>` that ends the element whose attributes start at `from`, read over braces and quotes, or -1. */
function endOfElement(code, from) {
  let depth = 0;
  let quote = null;
  for (let at = from; at < code.length; at += 1) {
    const ch = code[at];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    else if (ch === ">" && depth === 0) return at;
  }
  return -1;
}

/**
 * Whether an element's attributes carry `inert`: "always" (bare, or `{true}`,
 * on a page element), "conditional" (any other value), "a component" (handed
 * to a component, which may never pass it to the page), or null.
 */
function inertOf(name, attributes) {
  let depth = 0;
  let quote = null;
  for (let at = 0; at < attributes.length; at += 1) {
    const ch = attributes[at];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    else if (depth === 0 && /\s/.test(attributes[at - 1] ?? "") && /^inert(?![\w$-])/.test(attributes.slice(at))) {
      if (!/^[a-z]/.test(name)) return "a component";
      const [, value] = /^inert\s*(=\s*(?:\{\s*true\s*\}|[\s\S]))?/.exec(attributes.slice(at));
      return value === undefined || /^=\s*\{\s*true\s*\}$/.test(value) ? "always" : "conditional";
    }
  }
  return null;
}

/**
 * The elements a module draws, in order: each one's name, where its name
 * starts, its `inert` (`inertOf`) and the elements open around it; and where
 * each closing tag's name starts. An opening tag is read only where JSX can
 * open one, and an attribute's value is stepped over, so an element missed
 * either way leaves a closing tag that closes nothing read, or a card at a
 * place no element starts: both fail rather than pass. `unread` says why the
 * reading stopped, when it did.
 */
function elementsOf(code) {
  const elements = [];
  const closings = new Set();
  const open = [];
  for (let at = code.indexOf("<"); at !== -1; at = code.indexOf("<", at + 1)) {
    const closing = /^<\/\s*([A-Za-z][\w.-]*)?\s*>/.exec(code.slice(at));
    if (closing) {
      const name = closing[1] ?? "";
      if (open.pop()?.name !== name) return { elements, closings, unread: `a closing </${name}> that closes no element read` };
      if (name) closings.add(at + closing[0].indexOf(name));
      at += closing[0].length - 1;
      continue;
    }
    if (!opensAnElement(code, at)) continue;
    const [name] = /^[A-Za-z][\w.-]*|^(?=>)/.exec(code.slice(at + 1)) ?? [null];
    if (name === null) continue;
    const end = endOfElement(code, at + 1 + name.length);
    if (end === -1) return { elements, closings, unread: `an element <${name}> with no end` };
    const element = { name, at: at + 1, inert: inertOf(name, code.slice(at + 1 + name.length, end)), inside: [...open] };
    elements.push(element);
    if (code[end - 1] !== "/") open.push(element);
    at = end;
  }
  return { elements, closings, unread: open.length > 0 ? `an element <${open.at(-1).name}> never closed` : null };
}

/** Whether an element is one of the cards named: `<Card>`, or `<Cards.Card>` for a namespace. */
const isCard = (element, names) => names.has(element.name.split(".")[0]);

/**
 * What one listed module draws, held: each card it takes that asks the seam
 * drawn only as an element, inside a page element whose `inert` is always on.
 * `drawn` is the cards it draws.
 */
function inertDrawingProblems(file, code, unguarded) {
  const where = repoPath(file);
  const problems = [];
  const { names, handedOn } = cardsTakenBy(code, file, unguarded);
  for (const specifier of handedOn) problems.push(`${where} hands on ${specifier}, a card that asks the seam, which the guard cannot follow`);
  if (/\bimport\s*\(/.test(code)) problems.push(`${where} has a dynamic import, which the guard cannot read`);
  const body = withoutImports(code);
  const { elements, closings, unread } = elementsOf(body);
  if (unread) problems.push(`${where}: the guard cannot read its elements (${unread})`);
  const drawn = new Set();
  for (const name of names) {
    const starts = new Set(elements.filter((element) => isCard(element, new Set([name]))).map((element) => element.at));
    for (const { index } of body.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`, "g"))) {
      if (!starts.has(index) && !closings.has(index)) problems.push(`${where} uses ${name} other than as an element the guard can read`);
    }
  }
  for (const element of elements.filter((each) => isCard(each, names))) {
    drawn.add(element.name);
    const around = element.inside.map((each) => each.inert);
    if (around.includes("always")) continue;
    if (around.includes("conditional")) problems.push(`${where} draws <${element.name}> inside an element whose inert is conditional`);
    else if (around.includes("a component")) problems.push(`${where} draws <${element.name}> inside a component handed inert, not a page element carrying it`);
    else problems.push(`${where} draws <${element.name}> outside an inert element`);
  }
  return { problems, drawn };
}

/**
 * The cards drawn inert, held both ways: each listed module draws a card that
 * asks the seam, draws every one inert (`inertDrawingProblems`), imports no
 * provider and says why; and no module that is not listed, does not draw a
 * provider and does not draw the cards shut draws such a card inside an
 * element carrying `inert` in any form.
 */
function inertFindings(overrides = new Map(), inert = DRAWN_INERT) {
  const text = sourcesWith(overrides);
  const { unguarded } = walkUp(text, inert);
  const found = [];
  for (const [path, why] of Object.entries(inert)) {
    const file = abs(path);
    if (!text.has(file)) {
      found.push(`${path} is listed as drawing the cards inert and is not in the tree: take it off`);
      continue;
    }
    const { problems, drawn } = inertDrawingProblems(file, codeOf(text.get(file)), unguarded);
    found.push(...problems);
    if (drawn.size === 0) found.push(`${path} no longer draws a card that asks the seam: take it off`);
    if (drawsProviderIn(text, file)) found.push(`${path} imports a provider: a module listed as drawing the cards inert draws them under none`);
    if (why.length <= 30) found.push(`${path} needs its reason`);
  }
  for (const [file, source] of text) {
    const path = repoPath(file);
    if (Object.hasOwn(inert, path) || DRAWS_THEM_SHUT[path] || drawsProviderIn(text, file)) continue;
    const code = codeOf(source);
    if (!/\binert\b/.test(code)) continue;
    const { names } = cardsTakenBy(code, file, unguarded);
    if (names.size === 0) continue;
    const { elements, unread } = elementsOf(withoutImports(code));
    if (unread) found.push(`${path} takes a card that asks the seam and carries inert, and the guard cannot read its elements (${unread})`);
    for (const element of elements) {
      if (isCard(element, names) && element.inside.some((each) => each.inert !== null)) found.push(`${path} draws <${element.name}> inert and is not listed in DRAWN_INERT`);
    }
  }
  return found;
}

describe("every card that asks the seam for a write is drawn under a provider", () => {
  const text = sourcesWith();
  const askers = askersIn(text);

  test("the cards that ask it are found, among them the course home's", () => {
    const paths = askers.map(repoPath);
    for (const path of ["src/features/courses/weekly/CantMakeIt.tsx", "src/features/courses/timeAnswer/TimeAnswerCard.tsx", "src/features/courses/weekBlocks/ReflectStop.tsx"]) {
      assert.ok(paths.includes(path), `${path} no longer asks the seam: the walk is not reading`);
    }
  });

  test("every page or layout that reaches one reaches it through a module that draws a provider", () => {
    assert.deepEqual(providerFindings(), [], "a card that asks the seam is drawn with no provider: its presses would do nothing. Draw it inside the live writes");
  });

  test("the modules that draw the cards shut still do, and hand them nothing that writes", () => {
    for (const [file, why] of Object.entries(DRAWS_THEM_SHUT)) {
      const code = codeOf(text.get(abs(file)) ?? "");
      assert.ok(importersOf(askers).reached.has(abs(file)), `${file} no longer draws a card that asks the seam: take it off`);
      assert.match(code, /canWrite=\{false\}/, `${file} no longer draws the cards shut`);
      assert.deepEqual([...code.matchAll(/canWrite=\{([^}]*)\}/g)].map(([, value]) => value).filter((value) => value.trim() !== "false"), [], `${file} hands a card something that can write`);
      assert.ok(why.length > 30, `${file} needs its reason`);
    }
  });

  test("the modules that draw the cards inert draw every one inside an element always inert, import no provider, and are listed both ways", () => {
    assert.deepEqual(inertFindings(), [], "a card drawn with no provider must sit inside a page element that is always inert, in a module listed in DRAWN_INERT that imports no provider");
  });

  test("the modules that draw a provider are listed with what they wrap, both ways", () => {
    const drawing = [...text.keys()].filter((file) => drawsProviderIn(text, file)).map(repoPath).sort();
    assert.deepEqual(drawing, Object.keys(DRAWS_A_PROVIDER).sort());
    for (const [file, why] of Object.entries(DRAWS_A_PROVIDER)) assert.ok(why.length > 30, `${file} needs its reason`);
  });
});

// ---------------------------------------------------------------------------
// The guards' own self-test: each way round them, put back in memory
// ---------------------------------------------------------------------------

const SOURCE_CARD = "src/features/courses/weekBlocks/SourceCard.tsx";
const PAYLOAD = "src/lib/courses/seeItAs/payload.ts";
/** The cards of a week, worked out of its blocks, moved out of the overview route. */
const OVERVIEW_WEEK = "src/lib/courses/overviewWeek.ts";
/** The week editor's "See it as" view, drawn over the editor from what the route answered. */
const TYPED_VIEW = "src/features/courses/seeItAs/SeeAsTypedWeek.tsx";
const HOME_PROGRAMME = "src/app/(app)/dashboard/HomeProgramme.tsx";
const withTop = (path, top) => readFileSync(abs(path), "utf8").replace(/^("use client";\n)?/, (directive) => `${directive}${top}\n`);
const withEnd = (path, top, end) => `${withTop(path, top)}\n${end}\n`;

/**
 * A kind file the self-test writes in memory over one of the editor's kinds
 * that draws no member's card, so a listed kind coming off changes no case:
 * it draws the member's link box card in `body`, with `top` above its imports.
 */
const INERT_SUBJECT = "src/features/courses/weekEditor/kinds/text.tsx";
const INERT_CARD = "<LinkBoxCard block={block} runId={ctx.runId} weekId={ctx.weekId} row={null} loaded ownBox canWrite onSaved={() => {}} />";
const kindDrawing = (body, { top = "", card = true } = {}) =>
  `"use client";\n${top}${card ? 'import LinkBoxCard from "@/features/courses/weekBlocks/LinkBoxCard";\n' : ""}import type { KindProps } from "./types";\n\nexport default function Kind({ block, ctx }: KindProps<never>) {\n  return (\n    ${body}\n  );\n}\n`;
const SUBJECT_LISTED = { ...DRAWN_INERT, [INERT_SUBJECT]: "a kind file the self-test writes in memory, drawing the member's link box card" };

/**
 * Each way round a guard, as the change that would bring it, and the guard
 * that must find it. Every case changes files that exist, in memory only.
 */
const RED_CASES = [
  {
    name: "a write from the Firebase client, imported under another name, in a card every week page draws",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, 'import { setDoc as keep } from "firebase/firestore";', "export const keepIt = (ref: never) => keep(ref, {});") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /firebase\/firestore, imported by .*SourceCard\.tsx/,
  },
  {
    name: "a module carrying \"use server\", writing with the Admin SDK, reached from a card",
    files: {
      "src/lib/courses/weekWork/words.ts": `"use server";\nimport { getAdminDb } from "@/lib/firebase/admin";\nexport async function keepIt() { await getAdminDb()?.collection("courseProgress").doc("x").set({}); }\n${readFileSync(abs("src/lib/courses/weekWork/words.ts"), "utf8")}`,
    },
    finds: (overrides) => serverActionFindings(pagesGraph(overrides)),
    expect: /src\/lib\/courses\/weekWork\/words\.ts carries "use server"/,
  },
  {
    name: "fetch.call, the name fetch in another form, from a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const sendIt = () => globalThis.fetch.call(globalThis, "/api/courses/x", { method: "POST" });') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(a request \(the name fetch\)\)/,
  },
  {
    name: "a live read as the signed-in person: onSnapshot on the app's client database, from a card",
    files: {
      [SOURCE_CARD]: withEnd(
        SOURCE_CARD,
        'import { doc, onSnapshot } from "firebase/firestore";\nimport { getClientDb } from "@/lib/firebase/client";',
        'export const watchIt = () => onSnapshot(doc(getClientDb(), "courseProgress/x"), () => {});',
      ),
    },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /src\/lib\/firebase\/client\.ts \(the app's Firebase client/,
  },
  {
    name: "the course home's props built from a person's own answers: the time question read off the staff member's seat and registers",
    files: {
      "src/lib/courses/seeItAs/home.ts": withEnd("src/lib/courses/seeItAs/home.ts", 'import { timeQuestionFor } from "@/lib/courses/timeAnswer/seat";', "export const askedIt = timeQuestionFor;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/timeAnswer\/seat\.ts takes .* from src\/lib\/firestore\/courseEnrolments\.ts|src\/lib\/courses\/timeAnswer\/seat\.ts reads/,
  },
  {
    name: "the course home's leave rule asked with its read: the person's own row on the run's list",
    files: {
      "src/lib/courses/seeItAs/home.ts": withEnd("src/lib/courses/seeItAs/home.ts", 'import { leavePathFor } from "@/lib/courses/leaving";', "export const leftIt = leavePathFor;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/seeItAs\/home\.ts takes leavePathFor from src\/lib\/courses\/leaving\.ts, .*\(a rule whose other half reads a person's seat or register: pinned\)/,
  },
  {
    name: "a person's store one import away: the payload taking who finished, which reads everybody's boxes",
    files: {
      "src/lib/courses/seeItAs/payload.ts": withEnd("src/lib/courses/seeItAs/payload.ts", 'import { whoFinished } from "@/lib/courses/finishing/whoFinished";', "export const finishedIt = whoFinished;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/finishing\/whoFinished\.ts takes .* from src\/lib\/firestore\/courseExercises\.ts/,
  },
  {
    name: "a person's store straight in a \"See it as\" page",
    files: {
      "src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx": withEnd(
        "src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx",
        'import { normalizeExerciseResponse } from "@/lib/firestore/courseExercises";',
        "export const readIt = normalizeExerciseResponse;",
      ),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /see-as\/\[runId\]\/\[role\]\/weeks\/\[n\]\/page\.tsx takes normalizeExerciseResponse from src\/lib\/firestore\/courseExercises\.ts/,
  },
  {
    name: "the staff member's own seat read into the payload, through the member pages' gate",
    files: {
      "src/lib/courses/seeItAs/payload.ts": withEnd("src/lib/courses/seeItAs/payload.ts", 'import { getRunAccess } from "@/features/courses/runAccess";', "export const ownSeat = getRunAccess;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/seeItAs\/payload\.ts takes getRunAccess from src\/features\/courses\/runAccess\.ts/,
  },
  {
    name: "a stream from the server opened from a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const listen = () => new EventSource("/api/courses/x");') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(a stream from the server\)/,
  },
  {
    name: "a read written by collection name in the payload: everybody's boxes, with no import to see",
    files: {
      [PAYLOAD]: withEnd(
        PAYLOAD,
        "",
        'export const everybodys = async (db: Firestore, runId: string) => (await db.collection("courseExerciseResponses").where("runId", "==", runId).get()).docs.map((d) => d.data());',
      ),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/seeItAs\/payload\.ts reads courseExerciseResponses/,
  },
  {
    name: "a store no older list named, imported into the payload: the team's ratings of a person's work",
    files: { [PAYLOAD]: withEnd(PAYLOAD, 'import * as ratings from "@/lib/firestore/courseWorkRatings";', "export const rated = ratings;") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts takes \* from src\/lib\/firestore\/courseWorkRatings\.ts/,
  },
  {
    name: "another route's handler called from the payload",
    files: {
      [PAYLOAD]: withEnd(PAYLOAD, 'import { GET as predictionsOf } from "@/app/api/courses/runs/[runId]/predictions/route";', "export const asked = () => predictionsOf;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts takes GET from src\/app\/api\/courses\/runs\/\[runId\]\/predictions\/route\.ts/,
  },
  {
    name: "a dynamic import the walk cannot read, in the payload: a template literal",
    files: { [PAYLOAD]: withEnd(PAYLOAD, "", "export const late = async () => await import(`@/lib/firestore/courseExercises`);") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts \(a dynamic import the walk cannot read\)/,
  },
  {
    name: "an image address built from typed words, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const preview = (typed: string) => { const shown = new Image(); shown.src = "/api/courses/x?q=" + encodeURIComponent(typed); return shown; };') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(an image the browser fetches\)/,
  },
  {
    name: "a dynamic import the walk cannot read, in a card: the Firebase client by a template literal",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", "export const late = async () => (await import(`firebase/firestore`)).setDoc;") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(a dynamic import the walk cannot read\)/,
  },
  {
    name: "a type alias with no semicolon hiding the import under it, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, 'export type Kept = "a" | "b"\nimport { setDoc } from "firebase/firestore";', "export const keepIt = setDoc;") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /firebase\/firestore, imported by .*SourceCard\.tsx/,
  },
  {
    name: "an import of a file the walk does not read, from a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, 'import "@/features/hero/engine.js";', "") },
    finds: (overrides) => pagesGraph(overrides).unresolved,
    expect: /SourceCard\.tsx -> @\/features\/hero\/engine\.js \(resolves to a file the walk does not read\)/,
  },
  {
    name: "the person half's own reading of imports: a type alias with no semicolon hiding a person's store under it, in the payload",
    files: { [PAYLOAD]: withEnd(PAYLOAD, 'export type Kept = "a" | "b"\nimport { normalizeExerciseResponse } from "@/lib/firestore/courseExercises";', "export const readIt = normalizeExerciseResponse;") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts takes normalizeExerciseResponse from src\/lib\/firestore\/courseExercises\.ts/,
  },
  {
    name: "a style that loads an address built from typed words, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", "export const Shown = ({ typed }: { typed: string }) => <div style={{ backgroundImage: `url(${typed})` }} />;") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*a style that loads an address/,
  },
  {
    name: "a video whose source is typed words, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", "export const Played = ({ typed }: { typed: string }) => <video src={typed} />;") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*a video, a sound or an embed the browser loads/,
  },
  {
    name: "typed words kept in a cookie, which goes with every request after it, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const keepIt = (typed: string) => { document.cookie = "d=" + typed; };') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*a cookie/,
  },
  {
    name: "an assignment to window.location carrying typed words, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const goThere = (typed: string) => { window.location = "/learn?q=" + typed; };') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*a navigation built in code/,
  },
  {
    name: "a form with no action and nothing to stop it, which sends every named box in the page's address, in a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const Asked = () => <form><input name="q" /></form>;') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*a form the browser sends/,
  },
  {
    name: "a link whose address is built from words held in the page, which the browser prefetches, in a card",
    files: {
      [SOURCE_CARD]: withEnd(
        SOURCE_CARD,
        'import Link from "next/link";',
        'export function Typed() { const [typed, setTyped] = useState(""); return <Link href={"/learn?q=" + typed} onClick={() => setTyped("")}>x</Link>; }',
      ),
    },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*an address built from what was typed/,
  },
  {
    name: "the router sent to an address built from a box's value, in a card",
    files: {
      [SOURCE_CARD]: withEnd(
        SOURCE_CARD,
        'import { useRouter } from "next/navigation";',
        'export function Go() { const router = useRouter(); return <input onChange={(event) => router.push("/learn?q=" + event.currentTarget.value)} />; }',
      ),
    },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(.*an address built from what was typed/,
  },
  {
    name: "a document read by a path held in a variable, in the payload",
    files: { [PAYLOAD]: withEnd(PAYLOAD, "", "export const byPath = async (db: Firestore, path: string) => (await db.doc(path).get()).data();") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts reads by path, .*\(a read the guard cannot name\)/,
  },
  {
    name: "every collection there is, listed, in the payload",
    files: { [PAYLOAD]: withEnd(PAYLOAD, "", "export const everything = async (db: Firestore) => db.listCollections();") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts reads by listCollections, .*\(a read the guard cannot name\)/,
  },
  {
    name: "a request from the server to another route, carrying the staff member's cookie, in the payload",
    files: {
      [PAYLOAD]: withEnd(
        PAYLOAD,
        "",
        'export const asStaff = async (cookie: string) => fetch(new URL("/api/courses/runs/x/overview", "http://localhost"), { headers: { cookie } });',
      ),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /payload\.ts \(a request from the server/,
  },
  {
    name: "the cards of a week, moved out of the overview route, taking the reader of a person's own feedback",
    files: { [OVERVIEW_WEEK]: withEnd(OVERVIEW_WEEK, 'import { readOwnFeedback } from "@/lib/courses/feedback/readers";', "export const theirs = readOwnFeedback;") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/overviewWeek\.ts takes readOwnFeedback from src\/lib\/courses\/feedback\/readers\.ts/,
  },
  {
    name: "the route that draws a week as typed reading everybody's seats on the run, by collection name",
    files: {
      [SEE_AS_ROUTE]: withEnd(
        SEE_AS_ROUTE,
        "",
        'export const seats = async (db: Firestore, runId: string) => (await db.collection("courseEnrolments").where("runId", "==", runId).get()).docs;',
      ),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /weeks\/\[weekId\]\/see-as\/route\.ts reads courseEnrolments/,
  },
  {
    name: "the route that draws a week as typed taking from the intake rule a name it is not pinned for",
    files: {
      [SEE_AS_ROUTE]: withEnd(SEE_AS_ROUTE, 'import { intakeGroupSizing } from "@/lib/applications/intakes/placing/intakeRun";', "export const sizing = intakeGroupSizing;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /see-as\/route\.ts takes (.*, )?intakeGroupSizing(, .*)? from src\/lib\/applications\/intakes\/placing\/intakeRun\.ts, .*\(a rule whose other half reads a person's seat or register: pinned\)/,
  },
  {
    name: "the route that draws a week as typed calling another route's handler",
    files: { [SEE_AS_ROUTE]: withEnd(SEE_AS_ROUTE, "", "export const asked = (req: Request) => PUT(req);") },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /see-as\/route\.ts \(calls a route's handler\)/,
  },
  {
    name: "the week editor's See it as view importing the editor's own Save, which sends a request",
    files: { [TYPED_VIEW]: withEnd(TYPED_VIEW, 'import { useSendSave } from "@/features/courses/weekEditor/sendSave";', "export const saveIt = useSendSave;") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /src\/features\/courses\/weekEditor\/sendSave\.ts \(a request \(the name fetch\)\)/,
  },
  {
    name: "Home's card for the next session drawn with the live writes taken away from above it",
    files: {
      [HOME_PROGRAMME]: readFileSync(abs(HOME_PROGRAMME), "utf8")
        .replace('import LiveMemberWrites from "@/features/courses/memberWritesLive";\n', "")
        .replace("<LiveMemberWrites>", "<>")
        .replace("</LiveMemberWrites>", "</>"),
    },
    finds: (overrides) => providerFindings(overrides),
    expect: /src\/app\/\(app\)\/dashboard\/page\.tsx draws src\/features\/courses\/.* with no provider above it/,
  },
  {
    name: "a listed kind file that draws a second card outside its inert element",
    files: { [INERT_SUBJECT]: kindDrawing(`<>\n      <div inert>${INERT_CARD}</div>\n      ${INERT_CARD}\n    </>`) },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx draws <LinkBoxCard> outside an inert element/,
  },
  {
    name: "a listed kind file whose inert attribute is conditional",
    files: { [INERT_SUBJECT]: kindDrawing(`<div inert={ctx.weekNumber > 1}>${INERT_CARD}</div>`) },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx draws <LinkBoxCard> inside an element whose inert is conditional/,
  },
  {
    name: "a listed kind file whose inert is handed to a component, not a page element",
    files: { [INERT_SUBJECT]: kindDrawing(`<Fragment inert>${INERT_CARD}</Fragment>`, { top: 'import { Fragment } from "react";\n' }) },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx draws <LinkBoxCard> inside a component handed inert/,
  },
  {
    name: "a listed kind file that draws the card in an attribute's value, where the guard cannot place it",
    files: { [INERT_SUBJECT]: kindDrawing(`<div inert><Panel slot={${INERT_CARD}} /></div>`, { top: 'import Panel from "../Panel";\n' }) },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx uses LinkBoxCard other than as an element the guard can read/,
  },
  {
    name: "a new kind file that draws the card inert and is not listed",
    files: { [INERT_SUBJECT]: kindDrawing(`<div inert>${INERT_CARD}</div>`) },
    finds: (overrides) => inertFindings(overrides),
    expect: /kinds\/text\.tsx draws <LinkBoxCard> inert and is not listed in DRAWN_INERT/,
  },
  {
    name: "a listed kind file that imports the live provider",
    files: {
      [INERT_SUBJECT]: kindDrawing(`<LiveMemberWrites><div inert>${INERT_CARD}</div></LiveMemberWrites>`, {
        top: 'import LiveMemberWrites from "@/features/courses/memberWritesLive";\n',
      }),
    },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx imports a provider/,
  },
  {
    name: "a listed kind file that no longer draws a card that asks the seam",
    files: { [INERT_SUBJECT]: kindDrawing("<div inert><p>{ctx.runId}</p></div>", { card: false }) },
    finds: (overrides) => inertFindings(overrides, SUBJECT_LISTED),
    expect: /kinds\/text\.tsx no longer draws a card that asks the seam: take it off/,
  },
];

describe("the guards' self-test: each way round them, put back in memory, is found", () => {
  for (const red of RED_CASES) {
    test(red.name, () => {
      const overrides = new Map(Object.entries(red.files).map(([path, text]) => [abs(path), text]));
      for (const path of overrides.keys()) assert.ok(existsSync(path), `${repoPath(path)}: a red case changes a file that exists`);
      const found = red.finds(overrides);
      assert.ok(
        found.some((line) => red.expect.test(line)),
        `the guard passed what it exists to fail:\n${found.join("\n") || "(nothing found)"}`,
      );
    });
  }

  test("with nothing put back, every guard the cases use finds nothing", () => {
    const pages = pagesGraph();
    assert.deepEqual([...browserFindings(pages), ...serverActionFindings(pages), ...liveWriteFindings(pages), ...personFindings(personGraph()), ...providerFindings(), ...inertFindings()], []);
  });
});
