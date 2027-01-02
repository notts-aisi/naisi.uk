/**
 * Being named on a document is not a standing grant.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class
 *
 * A dozen documents carry an array of uids that decides what the people in it
 * may do: a run's `trackLeadUids`, a round's `reviewerUids`, a circulation's
 * `staffUids`, a worksheet's `authorUid`. Each array is written behind a bar —
 * the run roles route intersects with the approved accounts, the round roles
 * route runs `isEligibleAdmissionsReviewer` against each candidate's live user
 * document, a worksheet can only be created by a committee member. The same
 * bar is asked again when the authority is USED, because being named on a
 * document is not a standing grant: `getCurrentUser` refreshes the session
 * from the live user document on every request, and the bar is applied to that
 * session.
 *
 * `firestore.rules` applies the same rule: every helper that grants by naming
 * the caller carries a role test of its own (section 8 below walks them).
 *
 * The server-side half is `src/lib/firebase/eligibility.ts`: one registry of
 * bars, and `isNamedWithStanding(user, authority, named)` which asks both
 * halves of the question at once.
 *
 * ## What this guard does
 *
 * 1. It WALKS THE TREE for the raw comparison — an authority field tested
 *    against the caller's own uid without the helper — and fails on one that
 *    is not registered in `RAW_SITES` as something other than a gate, with a
 *    written reason. Both directions, with a per-file count, so a second site
 *    dropped into a file the registry already names fails instead of folding
 *    into the entry above it. A registered site whose compensating control
 *    lives elsewhere in the same file carries `provedBy`, a literal the file
 *    must still contain, so the entry is an assertion rather than a promise.
 *
 * 2. It checks the registry of bars against the tree in both directions: every
 *    authority is used by at least one file (a bar nobody calls is dead
 *    policy), and every authority NAMED in a call site exists in the registry
 *    (a typo would otherwise throw at run time, on the one branch nobody
 *    exercises).
 *
 * 3. It EXECUTES every bar against every persona and pins the whole matrix,
 *    including the approved-account floor, so widening one is a visible diff
 *    rather than a quiet predicate change.
 *
 * 4. It checks each bar AGREES WITH ITS APPOINTMENT SITE: the two admission
 *    round entries against the real `isEligibleAdmissionsReviewer`, the
 *    circulation entry against the real `canCirculateWorksheet`, the course
 *    entries against the roles routes' own `ELIGIBLE_ROLES` literal, and the
 *    worksheet entry against `isLibraryUser()` in `firestore.rules`. A bar
 *    stricter than its appointment is a support ticket; a bar looser than its
 *    appointment lets a name outlive its standing.
 *
 * 5. It executes the named cases in section 5 below.
 *
 * ## Scope
 *
 * It reads names, not types, so a gate keeps the field name of the authority
 * array it tests (`run.trackLeadUids.includes(actor.uid)`), not a local
 * binding that drops it (`const leads = run.trackLeadUids`). The scanner's
 * patterns are exercised on synthetic snippets below so a regex that had
 * quietly stopped matching fails rather than passes. Whether a route has a
 * gate at all is the gate-before-data guard's subject, not this one. And it
 * does not police ownership scalars that grant nothing beyond the caller's
 * own row (`tasks.creatorUid` on a personal task, `circulations.senderUid`):
 * those are not appointments, so there is no appointment bar to re-ask.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const { loadTs } = createLoader({
  stubs: new Map([["server-only", "export {};"]]),
});

const { AUTHORITY, holdsStanding, isNamedWithStanding } = await loadTs(
  join("lib", "firebase", "eligibility.ts"),
);
const USERS_MODULE = await loadTs(join("lib", "firestore", "users.ts"));
const { isEligibleAdmissionsReviewer, canCirculateWorksheet } = USERS_MODULE;

const repoPath = (file) => file.slice(REPO_ROOT.length + 1).split(sep).join("/");

// ---------------------------------------------------------------------------
// The scanner
// ---------------------------------------------------------------------------

/**
 * An authority whose FIELD NAME is too generic to walk the tree for, with the
 * reason. Its bar is registered, executed and checked against its appointment
 * site like every other; only the scanner half is missing, and saying so here
 * is the alternative to a scanner that reports every line in the repository.
 * Checked in both directions below. `alsoAsks`, where present, is a second
 * half of the bar that a session alone cannot answer: every file the walk
 * finds must call it as well as name the authority, or be an exception with
 * its reason.
 */
const UNSCANNABLE_FIELDS = {
  "courseEnrolments.uid": {
    why:
      "Scanning for `uid` would match `actor.uid` in every gate in the codebase and report " +
      "nothing usable, so the walk is done on the COLLECTION instead: every file that addresses " +
      "`courseEnrolments` by the caller's own id is derived from the tree below and must call " +
      "the helper.",
    // The walk that stands in for the field scan. Derived, not declared: any
    // file that builds an enrolment id from the caller is found.
    addressedBy: /courseEnrolmentId\(\s*[\w.\[\]"'` ]+,\s*(?:actor|user|viewer|session)[?!]?\.uid\s*\)/,
    exceptions: {
      "src/app/api/courses/runs/[runId]/enrol/route.ts":
        "This route WRITES the row rather than reading it as a grant, and it admits a `pending` " +
        "account on purpose: the pre-course opens during Welcome Week when every fresher who has " +
        "just registered is still pending. Its module comment says so, and says that access to " +
        "/learn afterwards is a separate decision, which is the decision the floor makes.",
      "src/lib/applications/intakes/apply/replyStore.ts":
        "A person's answer to what they were sent reads the caller's OWN seat on the intake's run to REFUSE " +
        "(somebody already in a group is told to leave from the course's own page, and nothing is written for " +
        "them) or, for somebody asked to accept their group who declines it, to END that seat as their own " +
        "leave does. The seat grants nothing here: it is the thing given back, and the caller's own " +
        "application, their own row on the run's list and their own seat are all this file writes.",
      "src/lib/applications/intakes/apply/groupAnswerStore.ts":
        "A person accepting the group they were asked to accept reads the caller's OWN seat to find what it " +
        "answers: the seat is the thing being answered about and grants nothing. It writes two fields on that " +
        "same seat and nothing else, and the intake applicant's gate refuses a rejected account before this " +
        "is reached, as it does for the reply beside it.",
      "src/lib/courses/leaveRun.ts":
        "The one leave, moved out of the enrol route's DELETE so that a reply of I can't make it " +
        "from somebody in a group takes the same code. It WRITES the caller's own row rather than " +
        "reading it as a grant, and admits whom that route admits, a pending account leaving an " +
        "open run included, for the reason that route's own exception gives.",
    },
  },
  "courseAttendance.cover.byUid": {
    why:
      "`byUid` is on every line's stamp, every facilitator's entry and every cover, so scanning for it would " +
      "report every register write. The walk is over the files that READ a register's cover by a person: the " +
      "query that finds the registers whose cover names them, and a test of a live grant against the caller.",
    addressedBy: /where\(\s*"cover\.byUid"\s*,\s*"=="|holds(?:Given)?Cover\([^;]*?(?:actor|user|viewer|session)[?!]?\.uid/,
    // The bar has two halves: the approved account the literal above asks,
    // and the run's (whether they run anything on the programme), which
    // a session cannot answer. A file that reads the field asks both.
    alsoAsks: {
      pattern: /\b(?:givenSessionStands|runsThingsOn)\s*\(/,
      why: "the run's half of the bar: `givenSessionStands`, or the give's own `runsThingsOn`",
    },
    exceptions: {
      "src/features/courses/runAccess.ts":
        "The run's layout lets somebody whose grant holds through to the register's page and no further. That " +
        "page asks the register's gate, which asks the bar (`givenSessionStands`), and tells somebody who no " +
        "longer stands so in a sentence; every route behind it refuses them.",
      "src/app/api/courses/groups/[groupId]/attendance/route.ts":
        "A save by somebody given the session re-reads the grant inside the write's own transaction, after " +
        "`gateGroupRegister` admitted them through `givenSessionStands`, so two presses at once agree on it.",
      "src/app/api/courses/groups/[groupId]/attendance/line/route.ts":
        "A line saved by somebody given the session re-reads the grant inside the save's own transaction, after " +
        "`gateGroupRegister` admitted them through `givenSessionStands`, so two presses at once agree on it.",
      "src/app/api/courses/groups/[groupId]/attendance/push/route.ts":
        "Finish by somebody given the session re-reads the grant inside the write's own transaction, after " +
        "`gateGroupRegister` admitted them through `givenSessionStands`, so the grant cannot end between the two.",
      "src/lib/courses/sessionReports/context.ts":
        "A session report by whoever took the register asks `gateGroupRegister` first, which holds somebody " +
        "given the session to `givenSessionStands`, and only then reads whether they hold that session's cover.",
    },
  },
  "circulationResponses.uid": {
    why:
      "The same shape one collection over: the response document is addressed by the caller's " +
      "own uid, so `uid` is again the wrong thing to grep for and the walk is over the files " +
      "that address a response by the caller instead.",
    addressedBy: /RESPONSES_SUBCOLLECTION\)\.doc\(\s*(?:actor|user|viewer|session)[?!]?\.uid\s*\)/,
  },
  "courseFacilitating.uid": {
    why:
      "A facilitator's standing is addressed by its run and the caller's own uid (`readStanding`, or the id " +
      "`standingId`), so `uid` is again the wrong thing to grep for and the walk is over the files that read a " +
      "standing about the caller instead.",
    addressedBy: /(?:readStanding|standingId|standingRef)\(\s*(?:db\s*,\s*)?[\w.\[\]"'` ]+,\s*(?:actor|user|viewer|session|caller|reader)[?!]?\.uid\s*\)/,
  },
};

/**
 * The field names the scanner watches, DERIVED from the registry rather than
 * listed here, so adding an authority extends the walk without a second edit.
 * A field name is watched across every collection that uses it: `authorUid`
 * catches the events, worksheets, courses and newsletter authors at once,
 * which is what makes a new collection's author gate visible on arrival.
 */
const FIELDS = [
  ...new Set(
    Object.values(AUTHORITY)
      .filter((bar) => !(bar.field in UNSCANNABLE_FIELDS))
      .map((bar) => bar.field.split(".")[1]),
  ),
].sort();

/**
 * How this codebase spells "the person making the request".
 *
 * The leading `(?:[\w$]+[?!]?\.)*` matters: eight server components under
 * `(app)/learn` gate on `access.user.uid`, and an expression anchored at the
 * bare name would have walked straight past every one of them.
 */
const SELF = "(?:[\\w$]+[?!]?\\.)*(?:actor|user|viewer|session|caller|me|current|self)[?!]?\\.uid";

/**
 * A file's own spellings of "the caller": SELF, plus any local binding
 * assigned from one. A gate written as `const uid = actor.uid;` and then
 * `run.trackLeadUids.includes(uid)` is the same gate, so the binding counts as
 * a spelling of the caller too.
 */
function selfExpressionFor(code) {
  const aliases = new Set();
  const decl = new RegExp(`(?:const|let|var)\\s+([\\w$]+)\\s*=\\s*${SELF}\\b`, "g");
  for (const m of code.matchAll(decl)) aliases.add(m[1]);
  if (aliases.size === 0) return SELF;
  return `(?:${SELF}|\\b(?:${[...aliases].join("|")})\\b)`;
}

/**
 * Every shape a gate is written in today, plus the near neighbours a future
 * one might reach for. Each is exercised on a synthetic snippet below.
 */
function patternsFor(field, self = SELF) {
  const f = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const SELF = self;
  return [
    // run.trackLeadUids.includes(actor.uid), asUidList(x.field).includes(…),
    // (event.collaboratorUids ?? []).includes(…)
    new RegExp(`${f}[\\s\\S]{0,12}\\.includes\\(\\s*${SELF}\\s*\\)`),
    // worksheet.authorUid === actor.uid  /  actor.uid === event.authorUid
    new RegExp(`${f}\\s*!?===?\\s*${SELF}`),
    new RegExp(`${SELF}\\s*!?===?\\s*[\\w.?!()\\[\\]{} ]{0,30}${f}\\b`),
    // .where("trackLeadUids", "array-contains", actor.uid), however the field
    // is spelled on the way in.
    new RegExp(`${f}[\\s\\S]{0,40}["']array-contains["']\\s*,\\s*${SELF}`),
    // run.trackLeadUids.indexOf(actor.uid)
    new RegExp(`${f}[\\s\\S]{0,12}\\.indexOf\\(\\s*${SELF}\\s*\\)`),
    // new Set(run.trackLeadUids).has(actor.uid): the Set spelling of the same
    // gate, which none of the five patterns above it reads.
    new RegExp(`${f}[\\s\\S]{0,60}?\\.has\\(\\s*${SELF}\\s*\\)`),
    // groups.some((g) => g.facilitatorUids… actor.uid) inside one expression
    new RegExp(`${f}[\\s\\S]{0,12}\\.(?:some|find|filter)\\([\\s\\S]{0,120}?${SELF}`),
  ];
}

/**
 * Source with comments removed, TypeScript casts removed and whitespace
 * collapsed, so a gate split across lines or written through
 * `(task.completerUids as unknown[]).includes(…)` reads as the one expression
 * it is. Dropping the cast matters: half the task routes read their arrays off
 * a raw snapshot and every one of them carries one.
 */
function scannableSource(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^[ \t]*\/\/.*$/gm, " ")
    .replace(/\s+as\s+(?:readonly\s+)?[\w.]+(?:\s*\[\s*\])*/g, "")
    .replace(/\s+/g, " ");
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(full)) yield full;
  }
}

/** `{ file -> { field -> matchCount } }` for every raw self-uid authority test. */
function scanTree() {
  const found = new Map();
  for (const file of walk(SRC)) {
    const code = scannableSource(file);
    const self = selfExpressionFor(code);
    for (const field of FIELDS) {
      if (!code.includes(field)) continue;
      // Collected as SPANS and merged where they overlap, so a site that two
      // patterns both see counts once: `matches` in the registry means sites
      // rather than pattern hits, and a second gate in the same file still
      // moves the number.
      const spans = [];
      for (const pattern of patternsFor(field, self)) {
        const global = new RegExp(pattern.source, "g");
        for (const m of code.matchAll(global)) {
          spans.push([m.index, m.index + m[0].length]);
        }
      }
      spans.sort((a, b) => a[0] - b[0]);
      const hits = [];
      for (const [start, end] of spans) {
        const last = hits[hits.length - 1];
        if (last && start < last[1]) last[1] = Math.max(last[1], end);
        else hits.push([start, end]);
      }
      if (hits.length === 0) continue;
      const path = repoPath(file);
      if (!found.has(path)) found.set(path, {});
      found.get(path)[field] = hits.length;
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// The registry of raw sites
// ---------------------------------------------------------------------------

/**
 * Every place in `src` that still compares an authority field to the caller's
 * own uid WITHOUT the helper, and why that is not a gate.
 *
 * `role` is one of:
 *   "client"      — a client component. The list it filters was already
 *                   filtered by `firestore.rules` or by the route that served
 *                   it; the grouping is cosmetic and the server decides.
 *   "not-a-gate"  — the comparison answers something other than "may this
 *                   caller act": excluding yourself from a mailing list,
 *                   scoping a query to your own rows, recognising your own
 *                   document.
 *
 * `matches` is the number of raw hits the scanner finds in that file, per
 * field. `provedBy`, where present, is the LIST of control literals the file
 * must still contain, one per branch the reason claims is covered, and each
 * one is written so it includes the control itself (`if (!x) return false;`)
 * rather than the expression the control tests, so deleting the `return`
 * beneath a control fails its entry. An entry without a `provedBy` is
 * asserting that no control is needed. Each control must also appear BEFORE
 * the comparison it compensates for, unless the entry says `controlAfter:
 * true` and explains why: a control that exists but runs after the branch it
 * guards is dead code.
 */
const RAW_SITES = {
  "src/lib/courses/coursework/deskLoad.ts": {
    role: "not-a-gate",
    matches: { facilitatorUids: 1 },
    why:
      "Not a gate. The one comparison leaves the reader out of the names under the ask's button (\"Odile sees it in " +
      "Thursday group's coursework.\"). Who may read the person's week is each door's gate and `writtenReviewRole`; who " +
      "may ask is `mayAskAgain`, which asks `isNamedWithStanding`; this list grants nothing.",
  },
  "src/lib/memberNotes/store.ts": {
    role: "not-a-gate",
    matches: { authorUid: 1 },
    why:
      "Not a gate. The one comparison decides whether an edit records `editedByUid` (somebody changing " +
      "another person's note). Who may read or write a note is `gateNotes` (the admin role on the session) or " +
      "the programme's door in `programme.ts`, each decided before anything is read; the author's uid grants nothing.",
  },
  "src/lib/memberNotes/programme.ts": {
    role: "not-a-gate",
    matches: { authorUid: 1 },
    provedBy: [
      'if (outcome.status === "none") return refuse(404, NOTES_WORDS.noProgramme);',
      'if (outcome.status === "not-yours") return refuse(403, NOTES_WORDS.notTheirs);',
    ],
    why:
      "`memberNotes.authorUid` is a note's writer, an ownership scalar and not an appointment, caught because " +
      "worksheets and events name their author the same way. The comparison only narrows a programme's lead to " +
      "the notes they added (`wroteIt`): who may change a note at all is the programme's door above it, " +
      "`loadProgrammeRun`, which asks `roleOnProgramme` and so the lead's standing on every request, so a lead " +
      "who no longer stands changes nothing, their own notes included.",
  },
  "src/app/(app)/events/manage/page.tsx": {
    role: "client",
    matches: { authorUid: 3, collaboratorUids: 2 },
    why:
      "Three list filters in a client component that sort the events the caller can already read " +
      "into 'mine', 'shared with me' and 'everyone else'. `firestore.rules` decides what the " +
      "listener returns and every edit goes through a route that applies the bar.",
  },
  "src/app/(app)/newsletter/page.tsx": {
    role: "client",
    matches: { authorUid: 4 },
    why:
      "`newsletterDrafts.authorUid` again, in the drafts list: two filters that split 'yours' " +
      "from 'everyone else's', one that decides whether the sent-copy link shows, and one that " +
      "renders the word 'You'. The draft, approve and send routes each re-read the live " +
      "newsletter permissions.",
  },
  "src/app/(app)/worksheets/(author)/[worksheetId]/page.tsx": {
    role: "client",
    matches: { authorUid: 1 },
    why:
      "Decides whether the editor renders read-only. Editing a worksheet is a client-direct " +
      "write, so the boundary is `isAuthor()` in `firestore.rules`, which carries the library " +
      "role test inside it; this page cannot widen what the rules allow.",
  },
  "src/features/events/EventEditor.tsx": {
    role: "client",
    matches: { authorUid: 1, collaboratorUids: 1 },
    why:
      "Draws or hides the editor's controls. The event document is written client-direct under " +
      "rules that pin `authorUid` and `collaboratorUids`, and the server routes that act on an " +
      "event apply the `events.*` bars.",
  },
  "src/features/newsletter/DraftEditor.tsx": {
    role: "client",
    matches: { authorUid: 1 },
    why:
      "`newsletterDrafts.authorUid`, not one of the appointment-gated arrays: the author is " +
      "whoever created the draft while holding `draftNewsletter`, which the send and approve " +
      "routes re-read from the live session. Caught here only because the scanner watches the " +
      "field NAME across every collection, which is the property that makes a new collection's " +
      "author gate visible on arrival.",
  },
  "src/features/worksheets/circulation/CirculationPage.tsx": {
    role: "client",
    matches: { staffUids: 1 },
    why:
      "Chooses between the staff view of a circulation and the recipient's own, through the " +
      "`const uid = user?.uid` alias the scanner follows. `firestore.rules` decides what the " +
      "listener behind it returns, through `isStaff()`, which asks the staff bar (committee, " +
      "admin or `circulateWorksheet`, each carrying the roster floor) beside the name.",
  },
  "src/features/worksheets/circulation/ResponseView.tsx": {
    role: "client",
    matches: { staffUids: 1 },
    why:
      "The same predicate one component down, deciding whether the reviewer panel renders. The " +
      "scores it would show are refused to a non-staff reader by the rules on the reviews " +
      "subcollection, not by this line.",
  },
  "src/features/tasks/components/TaskCard.tsx": {
    role: "client",
    matches: { completerUids: 1 },
    why:
      "Decides whether the card shows the completer's controls. Every action behind those " +
      "controls is a route that applies the `tasks.*` bars.",
  },
  "src/lib/firestore/coursePages.ts": {
    role: "not-a-gate",
    matches: { authorUid: 1, collaboratorUids: 1 },
    provedBy: ["if (!onTheRoster) return false;", "if (!holdsPermission) return false;"],
    why:
      "`canAuthorCoursePage` already re-reads a LIVE course permission from the session and " +
      "returns false before it looks at either field, which is this guard's rule applied by " +
      "hand. It cannot call the helper: the module is imported by client components " +
      "(CoursePageEditor, WeeklyThemes, useCoursePage) and says so at the type it declares for " +
      "the actor, so a `server-only` import here would break the client bundle.",
  },
  "src/app/api/courses/me/route.ts": {
    role: "not-a-gate",
    matches: { admissionsReviewerUids: 1, trackLeadUids: 1, facilitatorUids: 1 },
    provedBy: [
      'if (holdsStanding(actor, "courseRuns.trackLeadUids")) {',
      'if (holdsStanding(actor, "courseRuns.admissionsReviewerUids")) {',
      'if (!isNamedWithStanding(actor, "courseGroups.facilitatorUids", group.facilitatorUids)) continue;',
    ],
    // The only entry whose control legitimately runs AFTER the comparison: the
    // three queries are self-scoped reads that grant nothing on their own, and
    // the bar is applied where the result is turned into a role. Declared, so
    // that "after" is a decision rather than the absence of a check.
    controlAfter: true,
    why:
      "Three `array-contains` queries scoped to the caller's own uid, which is how the hub finds " +
      "the runs it might draw a door for. The bar is applied where the door is actually drawn: " +
      "on the two loops that add the `reviewer` and `lead` roles, and, for the groups that name " +
      "the caller as a facilitator (a facilitator who holds a place has a learner's row), " +
      "before any of them adds the `facilitator` role.",
  },
  "src/lib/courses/facilitatingMenuRead.ts": {
    role: "not-a-gate",
    matches: { facilitatorUids: 1 },
    provedBy: ['if (!isNamedWithStanding(user, "courseGroups.facilitatorUids", group.facilitatorUids)) continue;'],
    // The control runs after the query, as on the course hub: the query only
    // finds which groups name the caller, and decides nothing.
    controlAfter: true,
    why:
      "One `array-contains` query scoped to the caller's own uid (`ownGroupsQuery`), the one the menu's " +
      "answer asks (`src/lib/messages/writers.ts`, which once held it): it spares a member who facilitates " +
      "nothing the term's reads when the menu asks whether to draw Messages, and finds the groups the " +
      "Facilitating part may list. A group naming the caller grants nothing: Messages is `messageWriterOf`'s " +
      "answer, from the term, and every group is held to the facilitator's bar with `isNamedWithStanding` " +
      "before it is listed. The pages it links to ask their own gates again.",
  },
  "src/lib/search/load.ts": {
    role: "not-a-gate",
    matches: { facilitatorUids: 1 },
    provedBy: ['isNamedWithStanding(user, "courseGroups.facilitatorUids", group.facilitatorUids),'],
    // The control runs after the query: the query only finds the groups that might be the caller's.
    controlAfter: true,
    why:
      "Search finds the groups a caller might facilitate with one `array-contains` query scoped to their own " +
      "uid. A group naming them grants nothing: each is held to the facilitator's bar with " +
      "`isNamedWithStanding` (and to being live, on a run that is not being destroyed) before it is " +
      "searched, which is the group page's own gate.",
  },
  "src/app/api/members/roster/route.ts": {
    role: "not-a-gate",
    matches: { completerUids: 1, reviewerUids: 1 },
    provedBy: ['if (!session || !holdsStanding(session, "tasks.completerUids")) {'],
    why:
      "Two `array-contains` queries scoped to the caller's own task memberships, to resolve the " +
      "names of the people they share tasks with. The approved-account floor is applied at the " +
      "top of the handler, before either query runs.",
  },
  "src/app/api/courses/runs/[runId]/sync-tasks/route.ts": {
    role: "not-a-gate",
    matches: { completerUids: 1 },
    why:
      "A collision check on a mirror task whose id is built from the caller's own uid: is the " +
      "document already sitting at that address ours? It " +
      "decides whether to write, never whether the caller may.",
  },
  "src/app/api/courses/groups/[groupId]/shared-notes/[noteId]/route.ts": {
    role: "not-a-gate",
    matches: { authorUid: 1 },
    provedBy: ['if (!holdsStanding(actor, "courseEnrolments.uid")) {'],
    why:
      "A note shared with a group (`courseGroupSharedNotes.authorUid`) is its writer's own words, and the " +
      "comparison decides only that the caller is deleting their own note: an ownership scalar, not an " +
      "appointment, caught because worksheets name their author the same way. The roster floor is " +
      "applied above it, so an account that has lost its standing deletes nothing.",
  },
  "src/app/api/courses/runs/[runId]/overview/route.ts": {
    role: "not-a-gate",
    matches: { facilitatorUids: 2 },
    provedBy: ['isNamedWithStanding(actor, "courseGroups.facilitatorUids", g.facilitatorUids),'],
    why:
      "Leaves the caller out of who they are told to ask to swap a pack or a case (`askToSwap`), and out of each " +
      "group's facilitator names (`facilitatorNames`), so a facilitator who takes part in the group is never told to " +
      "ask themselves, nor named to themselves. It names, never admits: the route's gate is above it, and who " +
      "facilitates there is held to the bar with `isNamedWithStanding`.",
  },
  "src/app/api/tasks/[id]/send-for-review/route.ts": {
    role: "not-a-gate",
    matches: { reviewerUids: 1 },
    provedBy: [
      'isNamedWithStanding(viewer, "tasks.reviewerUids", task.reviewerUids);',
      "if (!canAccess) return NextResponse.json({ error: \"Forbidden\" }, { status: 403 });",
    ],
    why:
      "Removes the requester from the list of reviewers about to be emailed, so nobody is " +
      "notified of their own request. The handler's gate is above it and applies the bar.",
  },
  "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts": {
    role: "not-a-gate",
    matches: { reviewerUids: 1 },
    why:
      "Drops the submitting recipient from the reviewer list carried onto their own task, so a " +
      "person is never their own reviewer. Not an authorisation: this route's gate is the " +
      "response's own uid.",
  },
  "src/app/api/worksheets/circulations/route.ts": {
    role: "not-a-gate",
    matches: { reviewerUids: 1 },
    provedBy: [
      'isNamedWithStanding(actor, "worksheets.authorUid", worksheet.authorUid);',
      'if (!mayRead) {',
    ],
    why:
      "Dedupes the sender out of the reviewer list they submitted, before adding them back at " +
      "the head of it. The read gate above it applies the worksheet author bar.",
  },
};

// ---------------------------------------------------------------------------
// 1. The tree walk, both directions
// ---------------------------------------------------------------------------

const scanned = scanTree();

describe("the raw comparison, walked over the whole tree", () => {
  test("every raw authority test is registered as something other than a gate", () => {
    const unregistered = [...scanned.keys()].filter((path) => !(path in RAW_SITES));
    assert.deepEqual(
      unregistered,
      [],
      "these files test an authority field against the caller's own uid without the live bar.\n" +
        "Route it through `isNamedWithStanding` from src/lib/firebase/eligibility.ts, or add an\n" +
        "entry to RAW_SITES saying why it is not a gate:\n" +
        unregistered.map((p) => `  ${p}: ${JSON.stringify(scanned.get(p))}`).join("\n"),
    );
  });

  test("every registered site still exists, with the fields and the counts it claims", () => {
    for (const [path, entry] of Object.entries(RAW_SITES)) {
      const hits = scanned.get(path);
      assert.ok(hits, `${path} is in RAW_SITES but the scanner finds no raw test there`);
      assert.deepEqual(
        hits,
        entry.matches,
        `${path}: the raw tests in this file are no longer the ones the registry describes`,
      );
    }
  });

  test("every entry gives a real reason, and a claimed compensating control is really there", () => {
    for (const [path, entry] of Object.entries(RAW_SITES)) {
      assert.ok(
        ["client", "not-a-gate"].includes(entry.role),
        `${path}: role must be "client" or "not-a-gate", got ${entry.role}`,
      );
      assert.ok(
        typeof entry.why === "string" && entry.why.length > 60,
        `${path}: needs a written reason, not a placeholder`,
      );
      if (entry.provedBy) {
        assert.ok(
          Array.isArray(entry.provedBy) && entry.provedBy.length > 0,
          `${path}: provedBy is a LIST of control literals, one per branch the reason claims`,
        );
        const code = scannableSource(join(REPO_ROOT, path));
        // The FIRST raw comparison in the file, which is what each control is
        // compensating for. A control that exists but runs after it is dead
        // code, and an entry that only asserted existence stayed green when
        // the control was moved below the return it was guarding.
        const rawAt = Math.min(
          ...Object.keys(entry.matches).flatMap((field) =>
            patternsFor(field).map((pattern) => {
              const at = code.search(pattern);
              return at === -1 ? Infinity : at;
            }),
          ),
        );
        for (const control of entry.provedBy) {
          const at = code.indexOf(control.replace(/\s+/g, " "));
          assert.notEqual(
            at,
            -1,
            `${path}: claims to be covered by \`${control}\`, which the file no longer contains`,
          );
          if (entry.controlAfter) {
            assert.ok(
              at > rawAt,
              `${path}: \`${control}\` is registered as running after the comparison and no ` +
                "longer does, so the entry no longer describes the file",
            );
          } else {
            assert.ok(
              at < rawAt,
              `${path}: \`${control}\` now sits AFTER the comparison it is supposed to gate, ` +
                "so it can no longer refuse anybody",
            );
          }
        }
      }
      if (entry.role === "client") {
        const head = readFileSync(join(REPO_ROOT, path), "utf8").slice(0, 400);
        assert.match(
          head,
          /["']use client["']/,
          `${path}: registered as a client component but does not declare "use client"`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 1b. Every lead of an intake, read through `leadsOf`, against the caller
// ---------------------------------------------------------------------------

/**
 * `leadsOf(entry)` (`src/lib/applications/leads.ts`) hands every lead of an
 * intake, the lead then each co-lead, with NO bar asked. Comparing what it
 * hands to the caller's own uid is a raw authority test the field scan above
 * cannot see, because no field name is written at the site. So it is walked
 * for separately: every such site is listed here with why it is not a gate and
 * the control literal that holds the caller to the lead's bar after it.
 */
const LEADS_OF_SITES = {
  "src/lib/courses/requests/load.ts": {
    matches: 1,
    provedBy: "if ((await programmeLedBy(db, actor, runId)) !== null) runIds.push(runId);",
    why:
      "The Requests page finds the runs a reader might lead: the runs whose intake or programme names the caller " +
      "among its leads. That grants nothing: every candidate is held to the lead's gate, `programmeLedBy`, " +
      "which asks the lead's standing, before any of its requests is read.",
  },
};

/** Every shape a raw comparison of `leadsOf(…)` with the caller is written in. */
function leadsOfPatterns(self = SELF) {
  const call = "leadsOf\\([^()]*\\)";
  return [
    new RegExp(`${call}[\\s\\S]{0,12}\\.(?:includes|indexOf)\\(\\s*${self}\\s*\\)`, "g"),
    new RegExp(`${call}[\\s\\S]{0,12}\\.(?:some|find|filter|findIndex)\\([\\s\\S]{0,120}?${self}`, "g"),
    new RegExp(`new Set\\(\\s*${call}\\s*\\)[\\s\\S]{0,12}\\.has\\(\\s*${self}\\s*\\)`, "g"),
  ];
}

function leadsOfHits(code) {
  const self = selfExpressionFor(code);
  const starts = new Set();
  for (const pattern of leadsOfPatterns(self)) for (const m of code.matchAll(pattern)) starts.add(m.index);
  return [...starts].sort((a, b) => a - b);
}

describe("every lead, read through leadsOf, against the caller: walked over the whole tree", () => {
  const found = new Map();
  for (const file of walk(SRC)) {
    const path = repoPath(file);
    if (path === "src/lib/applications/leads.ts") continue;
    const code = scannableSource(file);
    if (!code.includes("leadsOf(")) continue;
    const hits = leadsOfHits(code);
    if (hits.length > 0) found.set(path, hits);
  }

  test("each shape is seen, and the one place that answers with the bar is not", () => {
    for (const snippet of [
      "if (leadsOf(programme).includes(actor.uid)) x();",
      "const i = leadsOf(entry).indexOf(user.uid);",
      "leadsOf(entry).some((uid) => uid === session.uid)",
      "new Set(leadsOf(entry)).has(viewer.uid)",
      "const uid = actor.uid; if (leadsOf(entry).includes(uid)) x();",
    ]) {
      assert.equal(leadsOfHits(snippet).length, 1, `not seen: ${snippet}`);
    }
    assert.equal(leadsOfHits("if (leadsWithStanding(actor, entry)) x(); const names = leadsOf(entry).map(nameOf);").length, 0);
  });

  test("every raw comparison of leadsOf with the caller is listed, and every listed one is still there, once", () => {
    const unlisted = [...found.keys()].filter((path) => !(path in LEADS_OF_SITES));
    assert.deepEqual(unlisted, [], "these files compare leadsOf(...) with the caller without the lead's bar: ask leadsWithStanding, or list the file in LEADS_OF_SITES with why it is not a gate");
    for (const [path, entry] of Object.entries(LEADS_OF_SITES)) {
      assert.equal(found.get(path)?.length ?? 0, entry.matches, `${path}: the comparisons are no longer the ones listed`);
      assert.ok(typeof entry.why === "string" && entry.why.length > 60, `${path}: needs a written reason`);
    }
  });

  test("the control each listed site claims is in its file, after the comparison it holds", () => {
    for (const [path, entry] of Object.entries(LEADS_OF_SITES)) {
      const code = scannableSource(join(REPO_ROOT, path));
      const at = code.indexOf(entry.provedBy.replace(/\s+/g, " "));
      assert.notEqual(at, -1, `${path}: the control is gone: ${entry.provedBy}`);
      assert.ok(at > (found.get(path)?.[0] ?? Infinity), `${path}: the control no longer follows the comparison it holds`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The registry against the tree, both directions
// ---------------------------------------------------------------------------

/** Every `"collection.field"` literal handed to the helper anywhere in src. */
function authoritiesNamedInTree() {
  const named = new Map();
  for (const file of walk(SRC)) {
    const path = repoPath(file);
    if (path === "src/lib/firebase/eligibility.ts") continue;
    const code = scannableSource(file);
    for (const m of code.matchAll(
      /(?:isNamedWithStanding|holdsStanding)\(\s*[\w.?!]+\s*,\s*"([^"]+)"/g,
    )) {
      if (!named.has(m[1])) named.set(m[1], []);
      named.get(m[1]).push(path);
    }
  }
  return named;
}

describe("the registry of bars against the tree", () => {
  const named = authoritiesNamedInTree();

  test("every authority named at a call site exists in the registry", () => {
    const unknown = [...named.keys()].filter((key) => !(key in AUTHORITY));
    assert.deepEqual(
      unknown,
      [],
      `these call sites name an authority the registry does not define, which throws at run time ` +
        `on whichever branch reaches it: ${unknown.map((k) => `${k} (${named.get(k).join(", ")})`).join("; ")}`,
    );
  });

  test("every authority in the registry is used by at least one file", () => {
    const unused = Object.keys(AUTHORITY).filter((key) => !named.has(key));
    assert.deepEqual(
      unused,
      [],
      `these bars are defined and called nowhere, which is dead policy: ${unused.join(", ")}`,
    );
  });

  test("every authority carries its field, its appointment site and a written reason", () => {
    for (const [key, bar] of Object.entries(AUTHORITY)) {
      assert.equal(bar.field, key, `${key}: \`field\` must repeat the key`);
      // "collection.field", or "collection.map.field" for a field inside a map
      // (`courseAttendance.cover.byUid`).
      assert.match(key, /^[a-zA-Z]+\.[a-zA-Z]+(?:\.[a-zA-Z]+)?$/, `${key}: keys are "collection.field"`);
      assert.ok(
        typeof bar.appointedBy === "string" && bar.appointedBy.length > 20,
        `${key}: name the file that WRITES the array`,
      );
      assert.ok(
        typeof bar.why === "string" && bar.why.length > 60,
        `${key}: needs a written reason, not a placeholder`,
      );
      assert.equal(typeof bar.test, "function", `${key}: needs a live test`);
    }
  });

  test("the scanner watches every field the registry names, or says why it cannot", () => {
    for (const bar of Object.values(AUTHORITY)) {
      if (bar.field in UNSCANNABLE_FIELDS) {
        assert.ok(
          UNSCANNABLE_FIELDS[bar.field].why.length > 60,
          `${bar.field}: an unscannable field needs a written reason, not a placeholder`,
        );
        assert.ok(
          !FIELDS.includes(bar.field.split(".")[1]),
          `${bar.field} is listed as unscannable and is being scanned anyway`,
        );
        continue;
      }
      assert.ok(
        FIELDS.includes(bar.field.split(".")[1]),
        `${bar.field} is registered but the scanner does not watch its field name`,
      );
    }
    for (const field of Object.keys(UNSCANNABLE_FIELDS)) {
      assert.ok(
        field in AUTHORITY,
        `${field} is excused from the walk but is not an authority at all`,
      );
    }
  });

  /**
   * The stand-in walk for an authority whose FIELD name cannot be grepped: find
   * every file that ADDRESSES the document by the caller's own uid, and require
   * each one to call the helper with that authority. Derived from the tree
   * rather than declared, so a fifth route that reads an enrolment as a gate
   * fails on arrival instead of being invisible to a three-name list.
   */
  test("every file that addresses one of those documents by the caller calls the helper", () => {
    for (const [authority, { addressedBy, exceptions, alsoAsks }] of Object.entries(
      UNSCANNABLE_FIELDS,
    )) {
      const offenders = [];
      let addressers = 0;
      for (const file of walk(SRC)) {
        const path = repoPath(file);
        if (path === "src/lib/firebase/eligibility.ts") continue; // the registry itself
        const code = scannableSource(file);
        if (!addressedBy.test(code)) continue;
        addressers += 1;
        if (path in (exceptions ?? {})) continue;
        if (!code.includes(`"${authority}"`)) offenders.push(path);
        else if (alsoAsks && !alsoAsks.pattern.test(code)) offenders.push(`${path} (asks the approved account, not ${alsoAsks.why})`);
      }
      assert.ok(
        addressers > 0,
        `${authority}: the stand-in walk matches nothing, so it is proving nothing. Its ` +
          "`addressedBy` expression has stopped describing how this document is addressed.",
      );
      assert.deepEqual(
        offenders,
        [],
        `these files address a ${authority.split(".")[0]} document by the caller's own uid and ` +
          `never ask whether that caller is still standing:\n  ${offenders.join("\n  ")}`,
      );
      for (const [file, why] of Object.entries(exceptions ?? {})) {
        assert.ok(why.length > 60, `${file}: an exception needs a written reason`);
        assert.ok(
          addressedBy.test(scannableSource(join(REPO_ROOT, file))),
          `${file} is excused from the ${authority} walk but no longer addresses one`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The bars, executed against every persona
// ---------------------------------------------------------------------------

function session(overrides) {
  return {
    uid: "u1",
    email: "u1@example.com",
    role: "member",
    suRecognised: false,
    permissions: {
      draftNewsletter: false,
      approveNewsletter: false,
      draftEvent: false,
      approveEvent: false,
      draftCourse: false,
      approveCourse: false,
      manageMembership: false,
      circulateWorksheet: false,
    },
    ...overrides,
  };
}

const PERSONAS = {
  pending: session({ role: "pending" }),
  rejected: session({ role: "rejected" }),
  member: session({ role: "member" }),
  // A plain member holding the one permission key that is orthogonal to role.
  // Rejected-with-the-key is the persona the approved-account floor exists for.
  memberWithCirculate: session({
    role: "member",
    permissions: { ...session().permissions, circulateWorksheet: true },
  }),
  rejectedWithCirculate: session({
    role: "rejected",
    permissions: { ...session().permissions, circulateWorksheet: true },
  }),
  committeeNonSu: session({ role: "committee" }),
  committeeSu: session({ role: "committee", suRecognised: true }),
  admin: session({ role: "admin" }),
};

/**
 * The whole matrix, written out. Widening a bar changes a letter here, which
 * is a diff a reviewer can see, rather than a predicate nobody re-reads.
 * Order: pending, rejected, member, member+circulate, rejected+circulate,
 * committee (non-SU), committee (SU), admin.
 */
const ORDER = [
  "pending",
  "rejected",
  "member",
  "memberWithCirculate",
  "rejectedWithCirculate",
  "committeeNonSu",
  "committeeSu",
  "admin",
];

const MATRIX = {
  "admissionRounds.reviewerUids": "-- - - - - Y Y".replace(/ /g, ""),
  "admissionRounds.finalDeciderUid": "-- - - - - Y Y".replace(/ /g, ""),
  "admissionRounds.leadUid": "-- - - - - Y Y".replace(/ /g, ""),
  "admissionRounds.coLeadUids": "-- - - - - Y Y".replace(/ /g, ""),
  "courseRuns.admissionsReviewerUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "courseRuns.trackLeadUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "courseRuns.runFacilitatorUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  // A run's author stands while they hold draftCourse, which no persona above but the admin does.
  "courseRuns.authorUid": "-- - - - - - Y".replace(/ /g, ""),
  "courseEnrolments.uid": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "courseGroups.facilitatorUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "courseAttendance.cover.byUid": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "events.authorUid": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "events.collaboratorUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "worksheets.authorUid": "-- - - - Y Y Y".replace(/ /g, ""),
  "circulationResponses.uid": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "circulations.staffUids": "-- - Y - Y Y Y".replace(/ /g, ""),
  "tasks.completerUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "tasks.reviewerUids": "-- Y Y - Y Y Y".replace(/ /g, ""),
  "courseFacilitating.uid": "-- Y Y - Y Y Y".replace(/ /g, ""),
};

describe("the bars, executed", () => {
  test("a run's author stands while they hold draftCourse on an account that stands, and not after", () => {
    const withDraft = (role) => session({ role, permissions: { ...session().permissions, draftCourse: true } });
    assert.equal(holdsStanding(withDraft("member"), "courseRuns.authorUid"), true);
    assert.equal(holdsStanding(withDraft("committee"), "courseRuns.authorUid"), true);
    assert.equal(holdsStanding(withDraft("rejected"), "courseRuns.authorUid"), false);
    assert.equal(holdsStanding(withDraft("pending"), "courseRuns.authorUid"), false);
    assert.equal(holdsStanding(session({ role: "member" }), "courseRuns.authorUid"), false);
  });

  test("the matrix names every authority, and only authorities", () => {
    assert.deepEqual(Object.keys(MATRIX).sort(), Object.keys(AUTHORITY).sort());
    for (const [key, row] of Object.entries(MATRIX)) {
      assert.equal(row.length, ORDER.length, `${key}: the row is not one cell per persona`);
    }
  });

  for (const [key, row] of Object.entries(MATRIX)) {
    test(`${key} answers the same for every persona it did when this landed`, () => {
      ORDER.forEach((persona, i) => {
        assert.equal(
          holdsStanding(PERSONAS[persona], key),
          row[i] === "Y",
          `${key} as ${persona}: expected ${row[i] === "Y" ? "standing" : "no standing"}`,
        );
      });
    });
  }

  test("no bar admits an account that is pending or rejected, whatever it carries", () => {
    for (const key of Object.keys(AUTHORITY)) {
      for (const persona of ["pending", "rejected", "rejectedWithCirculate"]) {
        assert.equal(
          holdsStanding(PERSONAS[persona], key),
          false,
          `${key} admitted ${persona}: the approved-account floor is not being applied`,
        );
      }
    }
  });

  test("an unknown authority throws rather than answering", () => {
    assert.throws(
      () => holdsStanding(PERSONAS.admin, "courseRuns.notAnArray"),
      /Unknown authority/,
    );
  });
});

describe("isNamedWithStanding asks both halves", () => {
  const AUTH = "courseRuns.trackLeadUids";

  test("named and standing is the only true", () => {
    assert.equal(
      isNamedWithStanding(PERSONAS.member, AUTH, ["u1", "other"]),
      true,
      "a named approved member holds the role",
    );
    assert.equal(
      isNamedWithStanding(PERSONAS.member, AUTH, ["other"]),
      false,
      "standing without membership is not authority",
    );
    assert.equal(
      isNamedWithStanding(PERSONAS.rejected, AUTH, ["u1", "other"]),
      false,
      "membership without standing is not authority",
    );
  });

  test("a single uid field works the same way", () => {
    assert.equal(isNamedWithStanding(PERSONAS.member, "events.authorUid", "u1"), true);
    assert.equal(isNamedWithStanding(PERSONAS.member, "events.authorUid", "u2"), false);
    assert.equal(isNamedWithStanding(PERSONAS.rejected, "events.authorUid", "u1"), false);
  });

  test("a field that is absent, malformed or hand-edited reads as not named", () => {
    for (const named of [undefined, null, "", 0, 42, {}, [42], [{ uid: "u1" }]]) {
      assert.equal(
        isNamedWithStanding(PERSONAS.admin, AUTH, named),
        false,
        `${JSON.stringify(named)} should not name anybody`,
      );
    }
  });

  test("a session with no uid is never named, even against an array of empties", () => {
    assert.equal(
      isNamedWithStanding(session({ uid: "", role: "admin" }), AUTH, ["", "u1"]),
      false,
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Each bar against its appointment site
// ---------------------------------------------------------------------------

describe("each bar agrees with the bar its appointment applied", () => {
  const ROUND_ROLES = readFileSync(
    join(SRC, "app", "api", "admissions", "rounds", "[roundId]", "roles", "route.ts"),
    "utf8",
  );
  const RUN_ROLES = readFileSync(
    join(SRC, "app", "api", "courses", "runs", "[runId]", "roles", "route.ts"),
    "utf8",
  );
  const GROUP_FACILITATORS = readFileSync(
    join(SRC, "app", "api", "courses", "groups", "[groupId]", "facilitators", "route.ts"),
    "utf8",
  );
  const RULES = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8");

  test("the round bars ARE isEligibleAdmissionsReviewer, the predicate the roles route runs", () => {
    assert.match(
      ROUND_ROLES,
      /if \(!isEligibleAdmissionsReviewer\(candidate\)\)/,
      "the round roles route no longer checks candidates against the live user document",
    );
    for (const key of [
      "admissionRounds.reviewerUids",
      "admissionRounds.finalDeciderUid",
      "admissionRounds.coLeadUids",
    ]) {
      for (const persona of ORDER) {
        assert.equal(
          holdsStanding(PERSONAS[persona], key),
          isEligibleAdmissionsReviewer(PERSONAS[persona]),
          `${key} and the appointment predicate disagree about ${persona}`,
        );
      }
    }
  });

  test("the course-role bars ARE the approved-accounts query the two roles routes intersect with", () => {
    for (const [name, source] of [
      ["the run roles route", RUN_ROLES],
      ["the group facilitators route", GROUP_FACILITATORS],
    ]) {
      assert.match(
        source,
        /const ELIGIBLE_ROLES = \["member", "committee", "admin"\] as const;/,
        `${name} no longer intersects with exactly the approved accounts`,
      );
      assert.match(
        source,
        /\.where\("role", "in", \[\.\.\.ELIGIBLE_ROLES\]\)/,
        `${name} no longer builds its candidate set from that constant`,
      );
    }
    for (const key of [
      "courseRuns.admissionsReviewerUids",
      "courseRuns.trackLeadUids",
      "courseRuns.runFacilitatorUids",
      "courseGroups.facilitatorUids",
    ]) {
      for (const persona of ORDER) {
        const approved = ["member", "committee", "admin"].includes(
          PERSONAS[persona].role,
        );
        assert.equal(
          holdsStanding(PERSONAS[persona], key),
          approved,
          `${key} and ELIGIBLE_ROLES disagree about ${persona}`,
        );
      }
    }
  });

  test("the worksheet author bar IS isLibraryUser(), the helper the rules put the role test inside", () => {
    assert.match(
      RULES,
      /function isLibraryUser\(\) \{ return hasRole\(\['committee', 'admin'\]\); \}/,
      "firestore.rules no longer defines the library tier as committee plus admin",
    );
    assert.match(
      RULES,
      /function isAuthor\(\) \{\s*return isLibraryUser\(\) && resource\.data\.authorUid == request\.auth\.uid;/,
      "firestore.rules no longer keeps the role test inside isAuthor()",
    );
    for (const persona of ORDER) {
      assert.equal(
        holdsStanding(PERSONAS[persona], "worksheets.authorUid"),
        ["committee", "admin"].includes(PERSONAS[persona].role),
        `the worksheet author bar and isLibraryUser() disagree about ${persona}`,
      );
    }
  });

  test("the event bars are the appointment's, or the widening is a written exception", () => {
    const COLLABORATORS = readFileSync(
      join(SRC, "app", "api", "events", "[id]", "collaborators", "route.ts"),
      "utf8",
    );
    assert.match(
      COLLABORATORS,
      /\.where\("role", "in", \["committee", "admin"\]\)/,
      "the collaborators route no longer offers exactly committee and admins",
    );
    // THE ONE DELIBERATE WIDENING IN THE REGISTRY, recorded here rather than
    // left as an omission. Appointment is committee-or-admin; the use bar is
    // an approved account, because the person responsible for an event is the
    // one whose name is on it. Narrowing it would take an event away from the
    // person running it.
    for (const persona of ORDER) {
      const user = PERSONAS[persona];
      const approved = ["member", "committee", "admin"].includes(user.role);
      for (const key of ["events.authorUid", "events.collaboratorUids"]) {
        assert.equal(
          holdsStanding(user, key),
          approved,
          `${key} is no longer the approved-account bar the broadcast route settled on (${persona})`,
        );
      }
    }
    assert.match(
      AUTHORITY["events.collaboratorUids"].why,
      /Appointment is narrower than this/,
      "the widening has stopped saying it is a widening",
    );
  });

  test("the task bars are the roster floor, because assignment applies no other", () => {
    // There is no role bar on being assigned a task and there should not be:
    // the visibility model puts plain members on their own. So the bar is the
    // floor, and the check is that it is EXACTLY the floor rather than
    // something that drifted upward and quietly stopped a member acting on
    // their own work.
    for (const persona of ORDER) {
      const user = PERSONAS[persona];
      const approved = ["member", "committee", "admin"].includes(user.role);
      for (const key of [
        "tasks.completerUids",
        "tasks.reviewerUids",
        "courseEnrolments.uid",
        "circulationResponses.uid",
      ]) {
        assert.equal(holdsStanding(user, key), approved, `${key} as ${persona}`);
      }
    }
  });

  test("the given session's bar is the give's: an approved account here, and runsThingsOn asked at every use", () => {
    // The give: an approved account (`approvedPerson`) that runs things on
    // the programme (`runsThingsOn`), asked of the person named in the press.
    const give = readFileSync(join(SRC, "app", "api", "courses", "groups", "[groupId]", "attendance", "cover", "route.ts"), "utf8");
    assert.match(give, /person = await approvedPerson\(db, press\.person\);/);
    assert.match(give, /if \(!\(await runsThingsOn\(db, run, person\)\)\) throw new CoverRefusal\(COVER_REFUSAL\.notRunning, 400\);/);
    const people = readFileSync(join(SRC, "lib", "courses", "registerCover", "people.ts"), "utf8");
    assert.match(people, /const APPROVED_ROLES = new Set\(\["member", "committee", "admin"\]\);/);
    assert.match(people, /export \{ runsThingsOn \} from "\.\/runsThings";/, "the give no longer asks the one function");
    // The use: the register's gate holds every given session to the same two halves.
    const gate = scannableSource(join(SRC, "lib", "courses", "registerAccess.ts"));
    assert.ok(gate.includes('import { runsThingsOn } from "./registerCover/runsThings";'), "the gate asks a different function");
    assert.ok(gate.includes('if (!holdsStanding(actor, "courseAttendance.cover.byUid")) return false;'));
    assert.ok(gate.includes("return runsThingsOn(db, { id: runId, trackLeadUids: (runSnap.data() ?? {}).trackLeadUids }, { standing: actor });"));
    assert.ok(gate.includes("return (await givenSessionStands(db, group.runId, actor)) ? keys : [];"), "the gate's given sessions no longer ask the bar");
    for (const persona of ORDER) {
      assert.equal(
        holdsStanding(PERSONAS[persona], "courseAttendance.cover.byUid"),
        ["member", "committee", "admin"].includes(PERSONAS[persona].role),
        `the given session's bar and approvedPerson disagree about ${persona}`,
      );
    }
  });

  test("the circulation staff bar is the union of the two ways a uid gets into staffUids", () => {
    for (const persona of ORDER) {
      const user = PERSONAS[persona];
      const approved = ["member", "committee", "admin"].includes(user.role);
      const expected =
        approved &&
        (["committee", "admin"].includes(user.role) || canCirculateWorksheet(user));
      assert.equal(
        holdsStanding(user, "circulations.staffUids"),
        expected,
        `the circulation staff bar disagrees with (library tier OR canCirculateWorksheet) about ${persona}`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 5. Named cases, pinned
// ---------------------------------------------------------------------------

describe("named cases where being on the document is not enough", () => {
  test("a demoted round reviewer or final decider loses the round", async () => {
    const { canSeeRound } = await loadTs(join("lib", "admissions", "roundRoutes.ts"));
    const { canDecideAppointments, canViewAppointmentQueue } = await loadTs(
      join("lib", "admissions", "appointmentQueueData.ts"),
    );
    const round = { reviewerUids: ["u1"], finalDeciderUid: "u1" };

    assert.equal(canSeeRound(PERSONAS.committeeSu, round), true, "still recognised, still on it");
    assert.equal(canDecideAppointments(PERSONAS.committeeSu, round), true);
    assert.equal(canViewAppointmentQueue(PERSONAS.committeeSu, round), true);

    for (const persona of ["member", "committeeNonSu", "pending", "rejected"]) {
      assert.equal(
        canSeeRound(PERSONAS[persona], round),
        false,
        `${persona} must not see a round they are only named on`,
      );
      assert.equal(
        canDecideAppointments(PERSONAS[persona], round),
        false,
        `${persona} must not appoint facilitators or mail applicants`,
      );
      assert.equal(canViewAppointmentQueue(PERSONAS[persona], round), false);
    }
    assert.equal(
      canDecideAppointments(PERSONAS.admin, { finalDeciderUid: "somebody-else" }),
      true,
      "admins stay resource-independent",
    );
  });

  test("an event's collaborator decides its requests while their account stands; an author decides while they hold draftEvent", async () => {
    // Approve and Turn down read `events.collaboratorUids` as well as the
    // author now (src/lib/events/signupAccess.ts), through the helper, so the
    // standing floor is asked at use. The collaborator bar is the widened one
    // the broadcast route settled: a collaborator demoted to member keeps the
    // event they help run, a rejected account keeps nothing.
    const { decidesSignups, signupAccessFor } = await loadTs(join("lib", "events", "signupAccess.ts"));
    const event = { authorUid: "someone-else", collaboratorUids: ["u1"] };
    for (const persona of ["member", "committeeNonSu", "committeeSu"]) {
      assert.equal(decidesSignups(PERSONAS[persona], event), true, `${persona} named as a collaborator`);
      assert.equal(signupAccessFor(PERSONAS[persona], event).requests, true, `${persona} named as a collaborator`);
    }
    for (const persona of ["pending", "rejected"]) {
      assert.equal(decidesSignups(PERSONAS[persona], event), false, `${persona} must not decide a request it is only named on`);
      assert.equal(signupAccessFor(PERSONAS[persona], event).requests, false, `${persona} must not see the requests`);
    }
    const authored = { authorUid: "u1", collaboratorUids: [] };
    const withDraft = session({ role: "member", permissions: { ...session().permissions, draftEvent: true } });
    assert.equal(decidesSignups(withDraft, authored), true);
    assert.equal(decidesSignups(PERSONAS.member, authored), false, "an author who no longer holds draftEvent decides nothing");
    assert.equal(signupAccessFor(PERSONAS.member, authored).requests, true, "and still sees the requests of the event their name is on");
    assert.equal(decidesSignups(session({ ...withDraft, role: "rejected" }), authored), false);
    assert.equal(decidesSignups(PERSONAS.committeeSu, { authorUid: "x", collaboratorUids: [] }), false, "SU recognition decides nothing it does not organise");
  });

  test("an ex-committee worksheet author cannot delete the document", () => {
    const author = "u1";
    assert.equal(
      isNamedWithStanding(PERSONAS.committeeNonSu, "worksheets.authorUid", author),
      true,
      "a committee author keeps their worksheet; SU recognition is not the library tier",
    );
    for (const persona of ["member", "pending", "rejected"]) {
      assert.equal(
        isNamedWithStanding(PERSONAS[persona], "worksheets.authorUid", author),
        false,
        `${persona} must not destroy a document the whole committee browses`,
      );
    }
  });

  test("a rejected track lead loses the allocation board and the admissions queue", () => {
    const run = { trackLeadUids: ["u1"], admissionsReviewerUids: ["u1"] };
    assert.equal(
      isNamedWithStanding(PERSONAS.member, "courseRuns.trackLeadUids", run.trackLeadUids),
      true,
      "a plain member track lead is a shipped product decision and stays",
    );
    for (const persona of ["pending", "rejected"]) {
      assert.equal(
        isNamedWithStanding(PERSONAS[persona], "courseRuns.trackLeadUids", run.trackLeadUids),
        false,
      );
      assert.equal(
        isNamedWithStanding(
          PERSONAS[persona],
          "courseRuns.admissionsReviewerUids",
          run.admissionsReviewerUids,
        ),
        false,
        `${persona} must not accept or reject applicants or send them the email`,
      );
    }
  });

  test("the two admissions subsystems answer differently, and the split is pinned", () => {
    // The run-level roles route offers every approved account by design and
    // documents why; the round-level one refuses anybody below the SU bar.
    // This pins the split, so raising the run bar is a deliberate, visible
    // change here.
    assert.equal(holdsStanding(PERSONAS.member, "courseRuns.admissionsReviewerUids"), true);
    assert.equal(holdsStanding(PERSONAS.member, "admissionRounds.reviewerUids"), false);
    assert.equal(holdsStanding(PERSONAS.committeeNonSu, "courseRuns.trackLeadUids"), true);
    assert.equal(holdsStanding(PERSONAS.committeeNonSu, "admissionRounds.reviewerUids"), false);
  });
});

// ---------------------------------------------------------------------------
// 6. The scanner's own patterns
// ---------------------------------------------------------------------------

describe("the scanner still matches what it claims to", () => {
  const POSITIVE = [
    "const isTrackLead = run.trackLeadUids.includes(actor.uid);",
    "const isLead = asUidList(run.trackLeadUids).includes(actor.uid);",
    "const isAuthor = worksheet.authorUid === actor.uid;",
    "if (viewer.uid === event.authorUid) return true;",
    "if (e.authorUid !== user?.uid) return false;",
    'db.collection("courseRuns").where("trackLeadUids", "array-contains", actor.uid)',
    "if (round.reviewerUids.indexOf(session.uid) >= 0) return true;",
    "groups.some((g) => g.facilitatorUids.includes(actor.uid))",
    "const staff = circulation.staffUids.includes(user.uid);",
  ];
  const NEGATIVE = [
    'isNamedWithStanding(actor, "courseRuns.trackLeadUids", run.trackLeadUids)',
    'isNamedWithStanding(viewer, "events.authorUid", event.authorUid)',
    'holdsStanding(actor, "courseRuns.trackLeadUids")',
    "patch.trackLeadUids = clean(body.trackLeadUids, COURSE_FIELD_LIMITS.maxTrackLeads);",
    "for (const uid of group.facilitatorUids) uids.add(uid);",
    "reviewerUids: circulation.reviewerUids.filter((uid) => uid !== target),",
    "const isCreator = viewer.uid === task.creatorUid;",
  ];

  const matchesAny = (snippet) =>
    FIELDS.some((field) =>
      patternsFor(field).some((pattern) => pattern.test(snippet.replace(/\s+/g, " "))),
    );

  test("it matches every gate shape in the tree", () => {
    for (const snippet of POSITIVE) {
      assert.ok(matchesAny(snippet), `the scanner no longer sees: ${snippet}`);
    }
  });

  test("it does not match the fixed shape, a write, or an unrelated field", () => {
    for (const snippet of NEGATIVE) {
      assert.ok(!matchesAny(snippet), `the scanner now false-positives on: ${snippet}`);
    }
  });

  test("comments cannot hide a gate from it, and cannot invent one", () => {
    const hidden = "const x = 1; /* run.trackLeadUids.includes(actor.uid) */";
    assert.ok(
      !matchesAny(scannableSource.name ? hidden.replace(/\/\*[\s\S]*?\*\//g, " ") : hidden),
      "a commented-out gate is not a gate",
    );
    assert.ok(
      matchesAny("run.trackLeadUids\n    .includes(actor.uid)"),
      "a gate split across two lines is still a gate",
    );
  });
});

// ---------------------------------------------------------------------------
// 7. The other way a grant outlives an account: a permissions key
// ---------------------------------------------------------------------------

/**
 * `permissions` is admin-granted and orthogonal to the governance role, which
 * is the point of it. What it is NOT is a grant that survives the account: the
 * floor lives in the `can*` helpers in `lib/firestore/users.ts`, which is
 * worth nothing if a route reads the raw key beside them.
 *
 * So the raw read is walked for, the same way the authority arrays are.
 */
const PERMISSION_KEYS = [
  "draftNewsletter",
  "approveNewsletter",
  "draftEvent",
  "approveEvent",
  "draftCourse",
  "approveCourse",
  "manageMembership",
  "circulateWorksheet",
];

/** file -> { matches, role, why } for every raw key read left in the tree. */
const RAW_PERMISSION_SITES = {
  "src/lib/firestore/users.ts": {
    matches: 9,
    role: "definition",
    why:
      "The nine `can*` helpers themselves, which is where the key is READ and where the roster " +
      "floor is applied. Every other site calls one of them.",
  },
  "src/lib/firestore/coursePages.ts": {
    matches: 2,
    role: "floored-locally",
    why:
      "`canAuthorCoursePage` writes the floor out by hand because this module is imported by " +
      "client components and cannot reach either shared helper. Its own RAW_SITES entry above " +
      "pins the two controls.",
  },
  "src/layout/AppShell.tsx": {
    matches: 7,
    role: "client",
    why:
      "The sidebar draws the drafter and approver entries off the live auth snapshot. Every one " +
      "of those entries lands on a layout or a route that applies the floored helper, so the " +
      "worst a stale key does here is show a link that redirects.",
  },
  "src/features/admin/adminMutations.ts": {
    matches: 1,
    role: "client",
    why:
      "`setPermissions` writing the map an admin just edited, key by key off `PERMISSION_KEYS`. " +
      "The bracket spelling is what made this visible; it is the WRITE surface for the map and " +
      "gates nothing, and the write itself is admin-only in `firestore.rules`.",
  },
  "src/features/admin/MemberItem.tsx": {
    matches: 4,
    role: "client",
    why:
      "The admin console's permission toggles, which DISPLAY the stored map and write it. " +
      "Reading the raw key is the point of the surface rather than a gate on it.",
  },
  "src/features/courses/WeekPlanBuilder.tsx": {
    matches: 1,
    role: "client",
    why:
      "Shows or hides a control in the run editor. The write behind it is a route that applies " +
      "`canApproveCourse`.",
  },
  "src/features/worksheets/circulation/CirculationPage.tsx": {
    matches: 1,
    role: "client",
    why:
      "Shows or hides the add-recipients control. The recipients route applies `canCirculate`, " +
      "which is `canCirculateWorksheet`.",
  },
  "src/lib/worksheets/access.ts": {
    matches: 1,
    role: "floored-locally",
    why:
      "`readAccounts` binds a stored user document's permission map to copy it, whole and " +
      "unread, onto the account it hands back. Nothing here tests a key: the one consumer that " +
      "decides anything with it is `standsAsCirculationStaff`, which asks `holdsStanding`, and " +
      "that applies the roster floor before `canCirculateWorksheet` reads the key.",
  },
  "src/lib/firebase/eligibility.ts": {
    matches: 1,
    role: "prose",
    why:
      "The words `permissions.draftEvent` inside the written reason on the `events.authorUid` " +
      "bar, which the scanner cannot tell from code because it is a string literal.",
  },
};

describe("a permissions key is not a standing grant either", () => {
  /**
   * Every spelling of a raw key read, not just the dotted one: bracket
   * notation, a constant key, a destructure and an alias binding are all
   * idiomatic in this codebase (`adminMutations.ts` already writes
   * `permissions[key]`).
   */
  const KEY = `(?:${PERMISSION_KEYS.join("|")})`;
  const KEY_READS = [
    // actor.permissions.approveEvent
    new RegExp(`permissions\\??\\.${KEY}\\b`, "g"),
    // actor.permissions["approveEvent"]  /  perms?.["approveEvent"]
    new RegExp(`permissions\\??\\.?\\[\\s*["'\`]${KEY}["'\`]\\s*\\]`, "g"),
    // const { approveCourse } = actor.permissions
    new RegExp(`\\{[^{}]{0,120}\\b${KEY}\\b[^{}]{0,120}\\}\\s*=\\s*[\\w.?!]*permissions\\b`, "g"),
    // const perms = actor.permissions   (the binding itself is the read)
    new RegExp(`(?:const|let|var)\\s+[\\w$]+\\s*=\\s*[\\w.?!]*\\.permissions\\b`, "g"),
    // const KEY = "approveEvent"; actor.permissions[KEY]
    new RegExp(`permissions\\??\\.?\\[\\s*[\\w$]+\\s*\\]`, "g"),
  ];

  const rawKeySites = (() => {
    const found = new Map();
    for (const file of walk(SRC)) {
      const code = scannableSource(file);
      // Merged spans again, so a site two spellings both see counts once.
      const spans = [];
      for (const pattern of KEY_READS) {
        for (const m of code.matchAll(pattern)) spans.push([m.index, m.index + m[0].length]);
      }
      spans.sort((a, b) => a[0] - b[0]);
      const hits = [];
      for (const [start, end] of spans) {
        const last = hits[hits.length - 1];
        if (last && start < last[1]) last[1] = Math.max(last[1], end);
        else hits.push([start, end]);
      }
      if (hits.length) found.set(repoPath(file), hits.length);
    }
    return found;
  })();

  test("every raw key read is registered, and every entry still exists", () => {
    assert.deepEqual(
      [...rawKeySites.keys()].sort(),
      Object.keys(RAW_PERMISSION_SITES).sort(),
      "a file reads a permissions key directly instead of through its `can*` helper in " +
        "src/lib/firestore/users.ts, where the roster floor lives",
    );
    for (const [path, entry] of Object.entries(RAW_PERMISSION_SITES)) {
      assert.equal(
        rawKeySites.get(path),
        entry.matches,
        `${path}: the raw key reads in this file are no longer the ones the registry describes`,
      );
      assert.ok(
        ["definition", "floored-locally", "client", "prose"].includes(entry.role),
        `${path}: unknown role ${entry.role}`,
      );
      assert.ok(
        typeof entry.why === "string" && entry.why.length > 60,
        `${path}: needs a written reason, not a placeholder`,
      );
      if (entry.role === "client") {
        const head = readFileSync(join(REPO_ROOT, path), "utf8").slice(0, 400);
        assert.match(
          head,
          /["']use client["']/,
          `${path}: registered as a client component but does not declare "use client"`,
        );
      }
    }
  });

  test("no route handler or server page reads a raw key", () => {
    const serverSide = [...rawKeySites.keys()].filter(
      (p) => p.startsWith("src/app/api/") || /\/(page|layout)\.tsx$/.test(p),
    );
    assert.deepEqual(
      serverSide,
      [],
      "these are ENFORCEMENT points and must call the floored helper: " + serverSide.join(", "),
    );
  });

  test("every helper applies the roster floor, executed", () => {
    const HELPERS = {
      canDraftNewsletter: "draftNewsletter",
      canApproveNewsletter: "approveNewsletter",
      canDraftEvent: "draftEvent",
      canApproveEvent: "approveEvent",
      canDraftCourse: "draftCourse",
      canApproveCourse: "approveCourse",
      canManageMembership: "manageMembership",
      canCirculateWorksheet: "circulateWorksheet",
      canAuthorAdmissionRound: "approveCourse",
    };
    assert.deepEqual(
      Object.keys(HELPERS).sort(),
      Object.keys(USERS_MODULE)
        .filter((name) => /^can[A-Z]/.test(name))
        .sort(),
      "the list of permission helpers is no longer the list this file executes",
    );
    for (const [helper, key] of Object.entries(HELPERS)) {
      const fn = USERS_MODULE[helper];
      for (const role of ["pending", "rejected"]) {
        assert.equal(
          fn({ role, permissions: { [key]: true } }),
          false,
          `${helper} admitted a ${role} account holding ${key}`,
        );
      }
      for (const role of ["member", "committee"]) {
        assert.equal(
          fn({ role, permissions: { [key]: true } }),
          true,
          `${helper} refused an approved ${role} holding ${key}`,
        );
        assert.equal(
          fn({ role, permissions: {} }),
          false,
          `${helper} admitted a ${role} without the key`,
        );
      }
      assert.equal(fn({ role: "admin", permissions: {} }), true, `${helper} refused an admin`);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. The same sentence in firestore.rules
// ---------------------------------------------------------------------------

/**
 * A route that refuses a rejected account is worth nothing if the browser can
 * read the same document directly. So this walks the rules file for every
 * helper that grants by NAMING the caller and requires each one to carry a
 * role test of its own.
 */
describe("the rules grant by name only to an account still on the roster", () => {
  const RULES = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8");

  /** helper name -> the role test it must carry, with the reason it is that one. */
  const NAMED_HELPERS = {
    isCompleter: ["isApprovedAccount()", "a task's completers"],
    isReviewer: ["isApprovedAccount()", "a task's reviewers"],
    canAccessParent: [
      "isApprovedAccount()",
      "the same two arrays, read from a task's comments, activity and attachments",
    ],
    isStaff: [
      "(hasRole(['committee', 'admin']) || canCirculateWorksheet())",
      "a circulation's staff, held to the bar the routes ask of the same array: committee, " +
        "admin or circulateWorksheet, each of which carries the roster floor",
    ],
    isParentStaff: [
      "(hasRole(['committee', 'admin']) || canCirculateWorksheet())",
      "the same staff and the same bar, from the responses and the reviews subcollections",
    ],
    isCollaborator: ["isApprovedAccount()", "an event's named collaborators"],
    isOwnEvent: ["isApprovedAccount()", "an event's author"],
    isCourseCollaborator: ["isApprovedAccount()", "a course's named collaborators"],
    isOwnCourse: ["isApprovedAccount()", "a course's author"],
    isOwnDraft: ["isApprovedAccount()", "a newsletter draft's author"],
    isOwnRun: ["isApprovedAccount()", "a run's author"],
    isRunTrackLead: ["isApprovedAccount()", "a run's track leads"],
    isParentRunTrackLead: ["isApprovedAccount()", "the same leads, from a group"],
    isNotedRunTrackLead: ["isApprovedAccount()", "the same leads, from a material note"],
    isSourceRunTrackLead: ["isApprovedAccount()", "the same leads, from a clone's source run"],
    isParentTemplateSourceRunTrackLead: [
      "isApprovedAccount()",
      "the same leads again, one level down inside a template's weeks",
    ],
    isEnrolledActive: [
      "isApprovedAccount()",
      "an enrolment row, which is the only client-direct member write in the courses tree",
    ],
    isOwner: [
      "isApprovedAccount()",
      "a worksheet response, which staff and reviewers read, unlike a personal task",
    ],
    isGroupFacilitator: ["isApprovedAccount()", "a group's facilitators"],
    canEditRun: ["isApprovedAccount()", "its track-lead disjunct; the rest are permissions"],
    isAuthor: ["isLibraryUser()", "a worksheet's author, whose role test is the library tier"],
  };

  /**
   * Ownership scalars over the caller's OWN row rather than appointments, so
   * there is no appointment bar to re-ask. Listed rather than skipped, with the
   * reason each is not an authority, and checked to still exist.
   */
  const NOT_APPOINTMENTS = {
    isTaskCreator: "the creator of a personal task, deleting the thing they made for themselves",
    progressShapeOk:
      "a SHAPE check on an incoming course-progress row, not a read gate: it pins the "
      + "written uid and the document id to the caller so nobody writes a row as somebody "
      + "else, and the access decision beside it is isEnrolledActive()",
  };

  /**
   * A rules expression that grants by naming the caller, in every spelling the
   * file uses or could reach for: membership of an array (`in`, `hasAny`),
   * equality against a scalar either way round, and a document PATH built from
   * the caller's uid, which is how `isEnrolledActive` spells it.
   */
  const NAMES_THE_CALLER =
    /request\.auth\.uid\s+in\s+|==\s*request\.auth\.uid|request\.auth\.uid\s*==|hasAny\(\s*\[\s*request\.auth\.uid|\$\([^)]{0,80}\+\s*request\.auth\.uid/;

  /** Bodies by name, matched with a brace counter rather than a regex. */
  function ruleFunctions(source) {
    const out = [];
    for (const m of source.matchAll(/function (\w+)\([^)]*\)\s*\{/g)) {
      const open = source.indexOf("{", m.index + m[0].length - 1);
      let depth = 0;
      let end = open;
      for (let i = open; i < source.length; i += 1) {
        if (source[i] === "{") depth += 1;
        else if (source[i] === "}") {
          depth -= 1;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
      out.push([m[1], source.slice(open, end + 1)]);
    }
    return out;
  }

  test("every helper that names the caller is found, and carries its role test", () => {
    // Both directions: a helper whose body tests `request.auth.uid` against a
    // document field must be in one of the two lists, and every entry must
    // still exist.
    const bodies = ruleFunctions(RULES);
    const namesTheCaller = bodies
      .filter(([, body]) => NAMES_THE_CALLER.test(body))
      .map(([name]) => name)
      .filter((name) => !(name in NOT_APPOINTMENTS));
    for (const [name, why] of Object.entries(NOT_APPOINTMENTS)) {
      assert.ok(why.length > 30, `${name}: needs a written reason`);
      assert.ok(
        bodies.some(([n]) => n === name),
        `${name} is excused as an ownership scalar but no longer exists in the rules`,
      );
    }
    assert.deepEqual(
      [...new Set(namesTheCaller)].sort(),
      Object.keys(NAMED_HELPERS).sort(),
      "a rules helper grants by naming the caller and is not in NAMED_HELPERS. Give it a role " +
        "test (isApprovedAccount(), or a narrower one) and register it here, or put it in " +
        "NOT_APPOINTMENTS with the reason it grants nothing beyond the caller's own row.",
    );
    for (const [helper, [test_, why]] of Object.entries(NAMED_HELPERS)) {
      const body = ruleFunctions(RULES)
        .filter(([name]) => name === helper)
        .map(([, b]) => b);
      assert.ok(body.length > 0, `${helper} is registered but no longer exists in the rules`);
      assert.ok(why.length > 10, `${helper}: needs a written reason`);
      for (const one of body) {
        assert.ok(
          one.includes(test_),
          `${helper} grants by name without ${test_}: ${why}`,
        );
      }
    }
  });

  test("a circulation's staff are held to the staff bar, whole, in all three helpers", () => {
    // The bar the routes ask of `circulations.staffUids` (the entry above:
    // committee, admin or circulateWorksheet on an account that stands). A
    // helper that floors at an approved account alone admits a plain member
    // named in the array, whom every staff route refuses, so the two layers
    // would answer the same person differently. Each helper is held to the
    // whole expression, not to a fragment of it.
    const flat = (text) => text.replace(/\s+/g, " ").trim();
    const STAFF_HELPER =
      /^\{ return isSignedIn\(\) && request\.auth\.uid in (?:circulation|parent)\(\)\.staffUids && \(hasRole\(\['committee', 'admin'\]\) \|\| canCirculateWorksheet\(\)\); \}$/;
    const holdsStaffBar = (body) => STAFF_HELPER.test(flat(body));

    // The checker itself refuses the shape that floors at the roster alone,
    // and a bar missing either half.
    assert.equal(
      holdsStaffBar(
        "{ return isSignedIn() && request.auth.uid in circulation().staffUids && isApprovedAccount(); }",
      ),
      false,
    );
    assert.equal(
      holdsStaffBar(
        "{ return isSignedIn() && request.auth.uid in parent().staffUids && hasRole(['committee', 'admin']); }",
      ),
      false,
    );
    assert.equal(
      holdsStaffBar(
        "{ return isSignedIn() && request.auth.uid in parent().staffUids && canCirculateWorksheet(); }",
      ),
      false,
    );

    const HEAD = "match /circulations/{circulationId} {";
    const head = RULES.indexOf(HEAD);
    assert.notEqual(head, -1, "the circulations block has moved or been renamed");
    // The block's own brace, not the one around the path variable.
    const open = head + HEAD.length - 1;
    let depth = 0;
    let close = open;
    for (let i = open; i < RULES.length; i += 1) {
      if (RULES[i] === "{") depth += 1;
      else if (RULES[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    const block = RULES.slice(open, close + 1);
    const inBlock = ruleFunctions(block);
    const staff = inBlock.filter(([name]) => name === "isStaff");
    const parentStaff = inBlock.filter(([name]) => name === "isParentStaff");
    assert.equal(staff.length, 1, "one isStaff() on the circulation");
    assert.equal(parentStaff.length, 2, "one isParentStaff() each on responses and reviews");
    for (const [name, body] of [...staff, ...parentStaff]) {
      assert.ok(
        holdsStaffBar(body),
        `${name}() in the circulations block no longer asks the staff bar whole: ${flat(body)}`,
      );
    }

    // The names the expression calls are the file's own, not a local copy
    // that could mean something else inside this block.
    for (const shadow of ["hasRole", "hasPerm", "canCirculateWorksheet", "isApprovedAccount"]) {
      assert.ok(
        !inBlock.some(([name]) => name === shadow),
        `the circulations block declares its own ${shadow}(), which would shadow the file's`,
      );
    }
    const outer = ruleFunctions(RULES);
    const circulate = outer.filter(([name]) => name === "canCirculateWorksheet");
    assert.equal(circulate.length, 1);
    assert.equal(flat(circulate[0][1]), "{ return hasPerm('circulateWorksheet'); }");
    // The first hasPerm is the top-level one the circulations block reaches;
    // the other two live inside the newsletter and events blocks.
    const hasPerm = flat(outer.find(([name]) => name === "hasPerm")[1]);
    assert.ok(
      RULES.indexOf("function hasPerm(") < head,
      "the top-level hasPerm() is no longer declared above the circulations block",
    );
    assert.ok(hasPerm.includes(".data.role == 'admin'"), "hasPerm() lost its admin exemption");
    assert.ok(hasPerm.includes("isApprovedAccount()"), "hasPerm() lost its roster floor");
    assert.ok(
      hasPerm.includes(".data.get(['permissions', key], false) == true"),
      "hasPerm() no longer reads the key it is asked about",
    );
  });

  test("no allow clause grants by naming the caller inline, outside a named helper", () => {
    // A grant written inline in an `allow` line is a grant the walk above
    // cannot read, so a NAMED helper is where a named grant goes, and the walk
    // keeps seeing it.
    // APPOINTMENT SHAPES ONLY: membership of a stored array, or a document path
    // built from the caller. The scalar `X == request.auth.uid` form is left to
    // the function walk above, because inline it is always self-scoping rather
    // than an appointment: it pins an incoming field or the document's own id
    // to the caller ("your own user doc", "the author of the comment you are
    // writing is you"), which grants nothing that could outlive the account.
    const INLINE_APPOINTMENT =
      /request\.auth\.uid\s+in\s+|hasAny\(\s*\[\s*request\.auth\.uid|hasOnly\(\s*\[\s*request\.auth\.uid|\$\([^)]{0,80}\+\s*request\.auth\.uid/;
    const offenders = [];
    for (const m of RULES.matchAll(/allow [^;]*?;/g)) {
      const clause = m[0];
      if (!INLINE_APPOINTMENT.test(clause)) continue;
      if (clause.includes("isApprovedAccount()")) continue;
      const line = RULES.slice(0, m.index).split("\n").length;
      offenders.push(`firestore.rules:${line}: ${clause.replace(/\s+/g, " ").slice(0, 110)}`);
    }
    assert.deepEqual(
      offenders,
      [],
      "these allow clauses name the caller without a roster floor and without going through a " +
        `named helper the walk above can read:\n  ${offenders.join("\n  ")}`,
    );
  });

  test("the floor helper is the roster, and the three hasPerm copies apply it", () => {
    assert.match(
      RULES,
      /function isApprovedAccount\(\) \{ return hasRole\(\['member', 'committee', 'admin'\]\); \}/,
      "isApprovedAccount() is no longer the roster",
    );
    const hasPerms = ruleFunctions(RULES).filter(([name]) => name === "hasPerm");
    assert.equal(hasPerms.length, 3, "the outer hasPerm plus the newsletter and events copies");
    for (const [, body] of hasPerms) {
      assert.ok(
        body.includes("isApprovedAccount()"),
        "a hasPerm copy grants a permissions key with no roster floor, so a rejected account's " +
          "stored keys would still count",
      );
    }
  });
});
