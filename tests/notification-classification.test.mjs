/**
 * Every send in `src`, and the class it belongs to.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies, no emulator).
 *
 * ## The rule this enforces
 *
 * The three classes, in one sentence each (they get their own page,
 * `docs/notifications.md`, in the documentation PR of this series):
 *
 *  - **grid** consults the member's row for its category before it sends;
 *  - **transactional** never consults it, because the member asked for this
 *    message by doing the thing it is about;
 *  - **notice** deliberately ignores it: a person responsible for an audience
 *    is addressing that audience about something they signed up for.
 *
 * Every send belongs to exactly ONE of those, the choice is made at the call
 * site, and the choice is invisible in the code. A route that emails a cohort
 * and a route that emails one applicant look identical from a diff; the only
 * difference is whether a preference was read three functions earlier. So the
 * choice is written down here, per (file, symbol), with a reason, and this
 * guard walks the tree in both directions:
 *
 *  - a call site the registry does not name FAILS, naming itself and its file,
 *    so a new sender cannot ship without somebody saying which class it is;
 *  - a registry entry whose file or symbol has gone FAILS, so the list cannot
 *    rot into a description of a tree that no longer exists.
 *
 * ## What "consults the row" is allowed to look like
 *
 * A grid entry's file (or the file its entry names in `via`) must reference one
 * of the MARKERS below. They are the ways a row is asked in this codebase, and
 * every one of them resolves through `resolveRow` in
 * `src/lib/firestore/notifications.ts`, which is the single table of defaults:
 *
 *  - `wantsCategory(`, the email column, off a normalised prefs object;
 *  - `addressesForSend(`, which is `wantsCategory` with address routing
 *    attached, and is how the newsletter send asks;
 *  - `wantsEmailForProfile(`, the email column off a raw user document the
 *    sender is already holding (`src/lib/email/preferences.ts`, added with this
 *    guard so the five task routes, the worksheet notifier and the due-soon job
 *    make the decision one way);
 *  - `wantsPushFor(`, the push column, server side;
 *  - `hasOptedOutOfCourseAnnouncements(`, the courses cell read as a refusal,
 *    which is `wantsEmailForProfile` inverted.
 *
 * That list is itself checked: each marker's defining file must reach the one
 * table, so a sixth way of asking cannot appear that resolves a row by hand.
 *
 * ## `via`: where the decision is actually made
 *
 * Several senders delegate. The five worksheet circulation routes call
 * `notifyWorksheetEvent`, and the row is consulted inside it; the task routes'
 * push mirrors consult `wantsPushFor` inside `mirrorTaskEmailToPush`. Marking
 * those files as ungated would be wrong and marking them as gated would be a
 * lie, so a grid entry may name `via`: the file where the row IS consulted.
 * The assertion then runs against that file, and the delegation is written
 * down rather than assumed.
 *
 * A notice entry may name `via` for the same reason: the register's push and
 * the `courses-next-week-email` job both send "Week N is open" through
 * `sendNextWeekEmail`, and the notice lane's door is called inside it. The
 * door is then looked for in that file, and that file must itself be
 * registered as a notice, so a delegation cannot point at a module that sends
 * some other class.
 *
 * ## One entry, two rows
 *
 * A grid entry's `row` is normally one of the four. `sendPushToRowAudience` in
 * `src/lib/push/rowAudience.ts` is the exception: it enumerates the devices
 * whose cell for a row it is HANDED is on, and both the newsletter send and the
 * event announcement call it. Its own `sendPushToUid` is therefore one call
 * site serving two rows, and neither of the two answers "which row is this" on
 * its own. So `row` may be an ARRAY, checked element by element, and the entry
 * names both. The alternative was filing a two-row helper under one row, which
 * is the registry describing the tree wrongly in order to fit its own shape.
 * The rows the helper's CALLERS choose are declared as usual, one row each, at
 * the call sites that choose them.
 *
 * ## Counting, and what file granularity still cannot do
 *
 * The registry is keyed `file#symbol`, and a key that only had to EXIST would
 * leave the most likely place a new send lands uncovered: a second call
 * dropped into a file whose key is already registered, which the scanner would
 * fold into the entry above it and pass in silence. So every entry also
 * carries `calls`, the number of times that file calls that symbol, and a
 * count that has moved fails naming both numbers. Adding a send to a
 * registered sender module is therefore the same conversation as adding a new
 * one: somebody says which class it is.
 *
 * What remains, and it is narrower: two calls of one symbol in one file share
 * one CLASS line. Six entries carry `calls: 2` today, five of them two
 * messages on one lane (the two verification variants, the confirm and
 * welcome pair, appoint and decline, the attendee and organiser cancellations,
 * a group reminder and its test to the presser) and one genuinely two lanes: `courseFacilitatorEmails.ts` calls `sendEmail`
 * for the cohort announcement (grid, courses) and for the group composer
 * (which becomes a notice in the notice-lane PR). That entry is classified by
 * the lane that consults a row, and each lane's own CALL SITE carries its own
 * entry further up, which is where the classification is legible. The class
 * assertions are therefore per FILE and not per entry: a file with any grid
 * entry must reference a marker; only a file whose entries are ALL
 * transactional is required to reference none.
 *
 * ## The tracked symbols are checked, not remembered
 *
 * `TRACKED` is the scanner's whole reach, so a wrapper missing from it takes
 * every call of that wrapper out of the registry silently. It is therefore
 * derived-checked rather than hand-kept: section 7 walks `src` for exported
 * `send*`/`notify*`/`mirror*` functions in files that reach a send primitive,
 * and fails on one that something else in `src` calls and this list does not
 * name. The other direction too: a tracked name the tree defines nowhere must
 * carry its reason in `NOT_BUILT_YET`.
 *
 * ## Not built yet, listed anyway
 *
 * `NOT_BUILT_YET` is where a tracked symbol the tree does not define yet says
 * why it is tracked anyway. It is EMPTY today: `sendNotice(` and
 * `sendNoticePush(` were its two entries, tracked ahead of the notice-lane PR
 * so that PR could add registry rows rather than edit this scanner, and both
 * are built now. The list stays because the next door will want it.
 *
 * ## The notice class, and what file granularity means for it
 *
 * A `notice` entry asserts two things about its file, and they are asserted at
 * different granularities for the reason the transactional rule already gives:
 *
 *  - PER ENTRY, the file must reach a door (`sendNotice(` or `sendNoticePush(`).
 *    A notice that does not go through a door carries no marker line, no
 *    `kind: "notice"` receipt and no surface, which is the whole of what makes
 *    the class visible.
 *  - PER FILE, and only for a file whose entries are ALL notice, the file must
 *    reference no grid marker at all. It cannot be per entry, because two files
 *    genuinely carry both lanes: `courseFacilitatorEmails.ts` renders the run
 *    announcement (grid, courses) and the group notice, and the run composer
 *    route sends an announcement or a notice depending on one flag in its body.
 *    Both are registered twice, once per lane, which is where the honesty lives;
 *    demanding that either file mention no marker would forbid the grid lane
 *    they also carry.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { SEND_DOOR_NAMES } from "./lib/sendDoors.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

// ---------------------------------------------------------------------------
// 1. The scanner
// ---------------------------------------------------------------------------

/**
 * Every symbol whose call is a send, or a decision to send.
 *
 * The primitives first, then the named wrappers: each one is a function that
 * ends in `sendEmail` or in a push, and each one is called from somewhere that
 * has to declare a class. A wrapper's own body is registered too, keyed by its
 * module, which is why `src/lib/events/sendRsvpEmail.ts#sendEmail` and the four
 * routes that call `sendRsvpEmail` all appear below.
 *
 * THIS LIST IS THE SCANNER'S WHOLE REACH, so a wrapper missing from it takes
 * every call of that wrapper out of the registry without a word. It is
 * therefore checked against the tree in both directions, in section 7: every
 * exported `send*`/`notify*`/`mirror*` function in a file that reaches a send
 * primitive, and that anything else in `src` refers to, must appear here; and
 * every name here must either be one of those or carry a written reason in
 * {@link NOT_BUILT_YET}.
 */
const TRACKED = SEND_DOOR_NAMES;

/**
 * Comments out, because a module header naming `sendEmail()` is prose and
 * `src/lib/firestore/emailSends.ts` has two of those. Strings are left in: a
 * string that looks like a call would be a false positive that costs a registry
 * line, and a scanner that parsed strings would be one that could be fooled by
 * one.
 */
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * A CALL, not a declaration and not a property access.
 *
 * The leading group refuses a preceding word character, `$` or `.`, so
 * `logEmailSend(` and `mailer.sendEmail(` are not `sendEmail(`. The
 * declaration is dropped separately, by looking at what sits immediately
 * before the name, because `export async function sendEmail(` is the one place
 * in the tree where the definition would otherwise register as its own caller.
 */
function callRegex(symbol) {
  return new RegExp(`(^|[^\\w$.])${symbol}\\s*\\(`, "g");
}

/** Every `file#symbol` this source calls, to HOW MANY TIMES it calls it. */
function callSitesIn(relPath, source) {
  const code = stripComments(source);
  const out = new Map();
  for (const symbol of TRACKED) {
    const re = callRegex(symbol);
    let match;
    while ((match = re.exec(code)) !== null) {
      const before = code.slice(Math.max(0, match.index - 40), match.index + match[1].length);
      if (/\bfunction\s+$/.test(before)) continue;
      const key = `${relPath}#${symbol}`;
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return out;
}

function tsFilesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsFilesUnder(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Repo-relative, forward slashes, so a key reads the same on every platform. */
const relPathOf = (file) => relative(REPO_ROOT, file).split(sep).join("/");

const SOURCE_BY_FILE = new Map();
/** `file#symbol` to the number of calls the tree has of it. */
const FOUND = new Map();
for (const file of tsFilesUnder(SRC)) {
  const rel = relPathOf(file);
  const source = readFileSync(file, "utf8");
  SOURCE_BY_FILE.set(rel, source);
  for (const [key, count] of callSitesIn(rel, source)) {
    FOUND.set(key, (FOUND.get(key) ?? 0) + count);
  }
}

// ---------------------------------------------------------------------------
// 2. The markers
// ---------------------------------------------------------------------------

/** Marker to the file that defines it. See the header. */
const MARKER_DEFINED_IN = {
  "wantsCategory(": "src/lib/firestore/notifications.ts",
  "addressesForSend(": "src/lib/firestore/notifications.ts",
  "wantsEmailForProfile(": "src/lib/email/preferences.ts",
  "wantsPushFor(": "src/lib/push/preferences.ts",
  "hasOptedOutOfCourseAnnouncements(": "src/lib/email/courseFacilitatorEmails.ts",
};
const GRID_MARKERS = Object.keys(MARKER_DEFINED_IN);

/** How a marker's own file is allowed to reach the one table of defaults. */
const REACHES_THE_TABLE = [
  "resolveRow(",
  "wantsCategory(",
  "wantsPush(",
  "wantsEmailForProfile(",
];

/** The notice lane's two doors. Neither exists yet; both are tracked. */
const NOTICE_MARKERS = ["sendNotice(", "sendNoticePush("];

const referencesAny = (rel, needles) => {
  const code = stripComments(SOURCE_BY_FILE.get(rel) ?? "");
  return needles.some((needle) => code.includes(needle));
};

// ---------------------------------------------------------------------------
// 3. The registry
// ---------------------------------------------------------------------------

/**
 * `calls` is how many times that file calls that symbol, and it defaults to
 * one because that is what almost every entry is. It is pinned rather than
 * counted so a SECOND send in a file the registry already names has to be
 * declared: without it the scanner folds the new call into the entry above and
 * the guard passes on a send nobody classified.
 */
const G = (row, reason, via, calls = 1) => ({ class: "grid", row, reason, via, calls });
/** Every row an entry serves, as a list. One row is the normal case. */
const rowsOf = (entry) => (Array.isArray(entry.row) ? entry.row : [entry.row]);
const T = (reason, calls = 1) => ({ class: "transactional", reason, calls });
/** The notice lane. Takes no row: it consults none, which is the point. `via`: see the header. */
const N = (reason, calls = 1, via) => ({ class: "notice", reason, calls, via });

/**
 * Every send in the tree, with the class it belongs to and why.
 *
 * Seeded on 7 September 2026 from the tree as it stood, one line of reasoning
 * each. A reason of "see the row above" is not a reason; each says what makes
 * this particular message the class it is.
 */
const REGISTRY = {
  // -- Tasks row: email ----------------------------------------------------
  "src/app/api/tasks/[id]/notify/route.ts#sendEmail": G(
    "tasks",
    "A comment or a mention on a task. Grid: the member can switch task email off on /profile, and the row's copy says mentions stop arriving with it.",
  ),
  "src/app/api/tasks/[id]/send-initial-notifications/route.ts#sendEmail": G(
    "tasks",
    "The you-have-been-added mail for a whole task roster at once.",
  ),
  "src/app/api/tasks/[id]/notify-member/route.ts#sendEmail": G(
    "tasks",
    "The same you-have-been-added mail, for one person added after the batch went out.",
  ),
  "src/app/api/tasks/[id]/send-for-review/route.ts#sendEmail": G(
    "tasks",
    "A review request to the reviewers of a task or one of its subtasks.",
  ),
  "src/app/api/tasks/[id]/send-review-outcome/route.ts#sendEmail": G(
    "tasks",
    "The batched outcome of a review pass, to everybody on the block.",
  ),
  "src/lib/worksheets/notify.ts#sendEmail": G(
    "tasks",
    "All four built circulation messages (assigned, submitted, feedbackReturned, copyEdited) go out through this one loop.",
  ),
  "src/lib/scheduler/jobs/worksheetDueReminders.ts#sendWorksheetDueSoonEmail": G(
    "tasks",
    "The scheduled due-soon nudge. The row is read in `resolveRecipient`, beside the address and the suppression check.",
  ),
  "src/lib/email/worksheetReminderEmails.ts#sendEmail": G(
    "tasks",
    "The due-soon template's send door. It has one caller and that caller consults the row before it gets here.",
    "src/lib/scheduler/jobs/worksheetDueReminders.ts",
  ),
  "src/lib/courses/weekReview/followUp.ts#sendEmail": G(
    "tasks",
    "A week review's follow-up: the you-have-been-added mail to each of the person's group's facilitators, as the task is made. Grid: their tasks row is read first, behind the site's task-email switch.",
  ),
  "src/lib/courses/explainers/schedule.ts#sendEmail": G(
    "tasks",
    "An explainer scheduled from a week's review: ONE email to whoever explains, beside the task each session gives them, as the tasks are made (born notified, so the task system sends none of its own). Grid: their tasks row is read first, behind the site's task-email switch. Nobody in the groups is emailed: their tickets say it, and \"Week N is open\" carries a line while it has not gone.",
  ),
  "src/app/api/worksheets/circulations/route.ts#notifyWorksheetEvent": G(
    "tasks",
    "Sending a worksheet: the `assigned` message to every recipient.",
    "src/lib/worksheets/notify.ts",
  ),
  "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#notifyWorksheetEvent": G(
    "tasks",
    "The same `assigned` message, for recipients added to a circulation already in flight.",
    "src/lib/worksheets/notify.ts",
  ),
  "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts#notifyWorksheetEvent": G(
    "tasks",
    "The `submitted` message telling reviewers somebody's answers are waiting.",
    "src/lib/worksheets/notify.ts",
  ),
  "src/app/api/worksheets/circulations/[circulationId]/responses/[uid]/return/route.ts#notifyWorksheetEvent": G(
    "tasks",
    "The `feedbackReturned` message telling a recipient a reviewer has written back.",
    "src/lib/worksheets/notify.ts",
  ),
  "src/app/api/worksheets/circulations/[circulationId]/notify-copy-edited/route.ts#notifyWorksheetEvent": G(
    "tasks",
    "The `copyEdited` message telling recipients the questions changed under them.",
    "src/lib/worksheets/notify.ts",
  ),

  // -- Tasks row: push -----------------------------------------------------
  "src/app/api/tasks/[id]/notify/route.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The comment email's push mirror. The push cell is read inside the mirror.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/app/api/tasks/[id]/send-initial-notifications/route.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside the batch you-have-been-added email.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/app/api/tasks/[id]/notify-member/route.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside the per-uid you-have-been-added email.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/app/api/tasks/[id]/send-for-review/route.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside the review request email.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/app/api/tasks/[id]/send-review-outcome/route.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside the batched review outcome email.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/lib/worksheets/notify.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The circulation messages' push mirror, sent only after its own email has gone.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/lib/scheduler/jobs/worksheetDueReminders.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The due-soon reminder's push leg. It is a leg rather than a mirror here: the circulation's own push switch can be on with its email switch off.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/lib/courses/weekReview/followUp.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside a week review follow-up's you-have-been-added email.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/lib/courses/explainers/schedule.ts#mirrorTaskEmailToPush": G(
    "tasks",
    "The push mirror beside the one email to whoever gives an explainer, landing on My work.",
    "src/lib/push/taskNotifications.ts",
  ),
  "src/lib/push/taskNotifications.ts#sendPushToUid": G(
    "tasks",
    "The mirror itself, and the one place `push.tasks` is read.",
  ),

  // -- Courses row: email --------------------------------------------------
  "src/lib/email/courseFacilitatorEmails.ts#sendEmail": G(
    "courses",
    "Two calls in one file: `sendCourseRunEmail` (the cohort announcement, gated by `resolveCohortAudience` here) and the group composer's TEST lane, which reaches the sender's own address and stays `course-test`. The group composer's real send moved to `sendNotice`, below. Classified by the lane that reads a row; each lane's call site carries its own entry.",
    undefined,
    2,
  ),
  "src/lib/email/courseFacilitatorEmails.ts#sendNotice": N(
    "The group composer's real send. It always ignored the courses row and never carried an unsubscribe footer, which IS the notice class; it now says so on the receipt and in the message.",
  ),
  "src/app/api/courses/runs/[runId]/email/route.ts#sendCourseRunEmail": G(
    "courses",
    "The cohort announcement composer. `resolveCohortAudience` drops everybody whose courses cell is a stored false before a single message is rendered.",
    "src/lib/email/courseFacilitatorEmails.ts",
  ),
  "src/lib/scheduler/jobs/registerReminders.ts#sendRegisterReminderEmail": G(
    "tasks",
    "The one reminder to a group's facilitators about an unfinished register: work they took on, like a worksheet's due-soon reminder, so their own tasks row is its off switch. `resolveFacilitator` reads it beside the address and the suppression check. Email only: this job has no push leg.",
  ),
  "src/lib/courses/registerRemind.ts#sendRegisterReminderEmail": G(
    "tasks",
    "The same reminder, pressed now by a programme's lead or an admin (the Overview's Remind), to the facilitators of one group whose register is not finished. Each goes through the job's own `resolveFacilitator`, which reads their tasks row beside the address and the suppression check, and claims the job's own marker, so a facilitator hears about one register once. Email only.",
    "src/lib/scheduler/jobs/registerReminders.ts",
  ),
  "src/lib/email/registerReminderEmail.ts#sendEmail": G(
    "tasks",
    "The register reminder's send door. Its two callers, the job and a lead's Remind, both consult the row through the job's own resolveFacilitator before they get here.",
    "src/lib/scheduler/jobs/registerReminders.ts",
  ),
  "src/lib/scheduler/jobs/admissionsReminders.ts#sendAdmissionEmail": G(
    "courses",
    "The admissions deadline reminder. A scheduled nag about a draft, so the courses row is its off switch; `resolveRecipient` reads it off the user document it fetches for the name. Email only: this job has no push leg, so the cell it reads gates the only channel it has.",
  ),
  "src/lib/scheduler/jobs/admissionsStageRelease.ts#sendAdmissionEmail": G(
    "courses",
    "The stage-release announcement telling applicants a new part of the form has opened.",
  ),
  "src/lib/scheduler/jobs/applicationPlaceConfirmations.ts#sendDecisionEmail": G(
    "courses",
    "The daily reminder to confirm a place while the form asks people to confirm by a day. A scheduled nudge about something the person already holds, so the courses row is its off switch; `hasOptedOut` reads it off the user document before the day's reminder is taken. Email only.",
  ),
  "src/lib/scheduler/jobs/applicationInvitationReminders.ts#sendDecisionEmail": G(
    "courses",
    "The daily reminder for an invitation nobody has answered. A scheduled nudge about something the person already holds, so the courses row is its off switch; `hasOptedOut` reads it off the user document before the day's reminder is taken. Email only: this job has no push leg, so the cell it reads gates the only channel it has.",
  ),

  // -- Courses row: push ---------------------------------------------------
  "src/lib/scheduler/jobs/admissionsStageRelease.ts#mirrorCourseDecisionToPush": G(
    "courses",
    "The stage announcement's push leg, and the one place both directions of the row are live at once: the email is sent whatever the push cell says, and the push is handed off whatever the EMAIL cell says (`mailCandidate` gives an `opted-out` skip a push-only lane). Two cells, two answers.",
    "src/lib/push/courseNotifications.ts",
  ),
  "src/app/api/admissions/rounds/[roundId]/decide/route.ts#mirrorCourseDecisionToPush": G(
    "courses",
    "The push beside an appointment or a decline. The decision email itself is transactional and goes either way.",
    "src/lib/push/courseNotifications.ts",
  ),
  "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#mirrorCourseDecisionToPush": G(
    "courses",
    "The push beside a course placement, in two words: the group's own email's, and the group email that takes an answer's (\"Your group is ready\", opening the person's application page). Same split: both emails are transactional.",
    "src/lib/push/courseNotifications.ts",
    2,
  ),
  "src/lib/push/courseNotifications.ts#sendPushToUid": G(
    "courses",
    "The mirror itself, and the one place `push.courses` is read.",
  ),

  // -- Newsletter row ------------------------------------------------------
  "src/app/api/newsletter/[id]/send/route.ts#sendEmail": G(
    "newsletter",
    "The only sender that addresses the newsletter row by email. `addressesForSend` returns an empty list for anybody who has not opted in, which is also how the per-address matrix is honoured.",
  ),
  "src/app/api/newsletter/[id]/send/route.ts#sendPushToRowAudience": G(
    "newsletter",
    "The same send's push leg, dispatched alongside the email loop. The push cell is a second answer to a second question: a member can take the newsletter on their phone and not in their inbox, and the two columns are read separately.",
    "src/lib/push/rowAudience.ts",
  ),

  // -- The shared device enumeration ---------------------------------------
  "src/lib/push/rowAudience.ts#sendPushToUid": G(
    ["newsletter", "events"],
    "ONE CALL SITE, TWO ROWS: it pushes to every account with a device whose cell for the row it is handed is on, and it reads that row through `wantsPushFor`. Only the two OPT-IN rows may be addressed this way, because an absent cell on `courses` or `tasks` reads as yes and the same scan would notify every account that has ever enabled a device.",
  ),

  // -- Transactional: account and identity ---------------------------------
  "src/app/api/register/route.ts#sendEmail": T(
    "The university-email magic link, sent because somebody typed their address into the registration form thirty seconds earlier.",
  ),
  "src/app/api/register/resend/route.ts#sendEmail": T(
    "The same magic link, resent because they pressed resend.",
  ),
  "src/app/api/verify-email/send/route.ts#sendEmail": T(
    "The verification link from /profile, and the already-registered variant that goes to the address instead of telling the browser who owns it.",
    2,
  ),
  "src/lib/aiSurvey/adminAlert.ts#sendEmail": T(
    "To the accounts that run the AI at Nottingham survey, at most once an hour, that it has reached its ceiling on codes and is asking people to wait. A count, and nothing about anybody.",
  ),
  "src/lib/aiSurvey/emailCheck.ts#sendUnloggedText": T(
    "The six-digit code somebody asked for in front of the anonymous AI at Nottingham survey, to the University address they typed: plain text, through the door that leaves no row in the send log.",
  ),

  // -- Transactional: applications and decisions ---------------------------
  "src/app/api/admin/application-emails/send/route.ts#sendEmail": T(
    "The membership application lifecycle mail (submitted, approved, rejected). A decision on somebody's own application.",
  ),
  "src/lib/email/collaboratorEmails.ts#sendEmail": T(
    "Collaborator submitted, approved and rejected. Same shape as the membership decisions.",
  ),
  "src/app/api/collaborators/route.ts#sendCollaboratorEmail": T(
    "The acknowledgement for a collaboration enquiry somebody has just submitted.",
  ),
  "src/app/api/collaborators/[id]/route.ts#sendCollaboratorEmail": T(
    "The decision on that enquiry, approved or rejected, to the person who sent it.",
  ),
  "src/lib/email/courseApplicationEmails.ts#sendEmail": T(
    "Course application submitted, decided and allocated, \"You’ve moved\" to somebody told their group and moved since, and the facilitators' emails beside them (\"You’re facilitating\", who has joined, who is no longer in their group): answers to one person about their own application or their own group, and a marked test of Publish's to whoever presses \"Send a test to me\".",
  ),
  "src/app/api/courses/runs/[runId]/apply/route.ts#sendCourseApplicationEmail": T(
    "The receipt for a course application, sent as it is submitted.",
  ),
  "src/app/api/courses/runs/[runId]/applications/[uid]/decide/route.ts#sendCourseApplicationEmail": T(
    "The decision on that application, accepted or not, to the applicant.",
  ),
  "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#sendCourseApplicationEmail": T(
    "The placement mail telling an accepted applicant which group they are in, \"You’ve moved\" telling somebody told their group and moved since about the group they are in now, and, from the same loop, the \"You're facilitating\" mail telling each facilitator of a group with people in it that they facilitate it, once per group, and the facilitators' notes of who has joined their group and who is no longer in it. Each is owed to its recipient by the press.",
  ),
  "src/app/api/courses/runs/[runId]/allocation/publish/test/route.ts#sendCourseApplicationEmail": T(
    "\"Send a test to me\" on the allocation board: the first email of each kind a press would send (the first person's placement email, the first \"You’ve moved\", the first facilitator's \"You're facilitating\", and the first notes of who has joined and who is no longer in a group), marked as a test, to the address on the presser's own session and nobody else. One call, in a loop over them.",
  ),
  "src/lib/email/intakeConfirmation.ts#sendEmail": T(
    "The receipt for an application to one course of a per-course term, to the person who has just pressed send, and the same email marked as a test to the decider who asked for one, at the address on their own session. Each answers its own press and consults no notification preference.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/send/route.ts#sendIntakeConfirmation": T(
    "The call site of that receipt: once, after the send's transaction has committed, to the address on the applicant's own session. A second press is refused before this point.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/let-through/route.ts#sendIntakeConfirmation": T(
    "The call site of the same receipt for an application that was kept back for a check: once, after the transaction that lets it through has committed (and cleared the mark, so a second press is refused before this point), to the address stored on the application at the send.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test/route.ts#sendIntakeConfirmationTest": T(
    "The call site of the test: an admin or the intake's lead presses \"Send me a test\", and it goes to the address on their own session, or to the society's shared inbox when they choose it by the word `shared`, and nobody else.",
  ),
  "src/lib/email/intakeOutcome.ts#sendEmail": T(
    "The seven emails a decision sends (a place, an invitation to talk, another course, an invitation, a kind no, a reversal, a second place) to the person it is about, and the same email marked as a test to the decider who asked, at the address on their own session. Each answers a decision somebody pressed send on and consults no notification preference. A hold and a decline have no email kind and send nothing. The same second-place email also goes, once, to the person on Autumn's combined form when an admin gives them a second place, with the admin's own message.",
    3,
  ),
  "src/lib/applications/intake/secondPlace.ts#sendSecondPlaceMessage": T(
    "The call site of the combined form's second-place message: once, after the place is written, to the person it is about, carrying the message the admin wrote and pressed send on. A place taken back sends nothing, and a second press of the same give is refused before this point.",
  ),
  "src/lib/applications/intakes/decide/sendOne.ts#sendIntakeOutcome": T(
    "The call site of those emails: once per send, after the send's transaction has committed, behind a claimed marker on the decision so a retry or a second press cannot send it twice.",
  ),
  // ADDED (December 2026): chasing an offer nobody has answered. Each is an `offer-reminder` or `offer-more-time` row
  // in the email log, and the withdrawal's email goes through the call site above (`offer-withdrawn`).
  // ADDED (December 2026): an ask for a different group, decided. Each goes to the person alone, about their own place.
  "src/lib/applications/intakes/decide/groupAsks.ts#sendCourseApplicationEmail": T(
    "The call sites of the two emails about a person's own ask for a different group, and of their test: the move to a group they asked for (\"You’re now in {group}\"), and Write back (\"Your group for {course}\"), each once per press to the person alone after the decision's transaction has committed; and the test of both to the presser's own address. They answer the person's own ask and consult no notification preference.",
    3,
  ),
  "src/lib/applications/intakes/decide/remind.ts#sendIntakeOutcome": T(
    "The call site of a reminder about one offer the person has not answered: their own offer sent again, with one line above it, once per press, after a transaction that asked who may and claimed the offer's chase record, so two presses send one email; at most three for one offer. It answers an offer they were sent and consults no notification preference, as the offer itself did not.",
  ),
  // ADDED (December 2026): chasing a group answer. A `group-reminder` row in the email log.
  "src/lib/email/groupReminder.ts#sendEmail": T(
    "The reminder of a group answer: the group email that asked one person to accept their group, written by its own composer from the facts the press writes it from, sent again to that person alone with the approved line above it. It answers the group email they were sent, once per press by the intake's lead or an admin, and consults no notification preference, as the group email did not. Its test (\"Send me a test\" in the Remind's dialog) is the same email, marked as a test, to the presser's own address and nobody else.",
  ),
  "src/lib/applications/intakes/decide/groupRemind.ts#sendGroupReminder": T(
    "The call sites of that reminder: once per press, after a transaction that asked who may, whether they still wait for their group answer with no ask for a different group open and were not moved since they were told, and claimed the group email's own record, so two presses send one email; at most three for one group email. And its test, after the same questions, to the address on the presser's own session alone.",
    2,
  ),
  "src/lib/applications/intakes/decide/moreTime.ts#sendIntakeOutcome": T(
    "The call site of more time to answer one offer: the person's own offer sent again with the later day and one line above it, once, after the transaction that moved the day has committed, behind a claimed marker on the offer's chase record. It answers an offer they were sent and consults no notification preference.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test/route.ts#sendIntakeOutcomeTest": T(
    "The call site of the test: an admin or the intake's lead presses \"Send me the test\" for one kind, and it goes to the address on their own session and nobody else.",
  ),
  "src/lib/email/intakeStageEmail.ts#sendNotice": N(
    "An email a decider of a per-course intake writes to the people at one stage of their application (started and not sent, sent and in review, on hold, accepted with no reply yet, or everyone who sent one), drawn by the one door that carries the lane's marker (surface intake-applicants, which names no stage) and its kind notice receipt, with no unsubscribe link. It reaches them whatever their notification settings say, as the notice lane does: an applicant has asked us something, and this is the people who run the intake writing about their own application, not a message from a list. The marker, the surface and the email say nothing of where the application stands, so the people on hold are not told they are. The caps are 3 an hour per sender and group and 10 a day per group, claimed together before anybody is emailed, and 300 people at most; a press over any of them is refused whole.",
  ),
  "src/lib/applications/intakes/stageEmail/press.ts#sendIntakeStageEmail": N(
    "The call site of that notice: once per person, after the send's transaction has committed, behind a claimed marker on the stage email's record (claims.<uid>) so a retry or a second press cannot send anybody the same email twice. Email only: no push leg.",
    1,
    "src/lib/email/intakeStageEmail.ts",
  ),
  "src/lib/email/intakeStageEmail.ts#sendEmail": T(
    "The same email marked as a test, to the decider who asked, at the address on their own session and nobody else's; no notice marker, because nobody's settings were passed over. It answers its own press and consults no notification preference.",
  ),
  "src/lib/applications/intakes/stageEmail/press.ts#sendIntakeStageTest": T(
    "The call site of the test: a decider presses \"Send me a test\" and it goes to the address on their own session and nobody else's, as the first person of the group would get it.",
  ),
  "src/lib/email/courseEnrolmentEmails.ts#sendEmail": T(
    "The dropped-out note confirming a member is off a run. A change to their own enrolment.",
  ),
  "src/lib/courses/leaveRun.ts#sendCourseDroppedOutEmail": T(
    "The call site of that note, in the one leave both doors take: Leave the programme on the programme page, and I can’t make it from somebody in a group on their application page. It goes to the person who left and nobody else.",
  ),
  "src/lib/courses/feedback/send.ts#sendEmail": T(
    "The \"you have feedback\" email, sent in a batch: one message to each person whose feedback an admin's press left ticked, however many pieces it announces, saying feedback on their own week is on the site with a link to that week's page, and carrying none of it; and a rehearsal of the first such email, marked as a test, to the address on the presser's own session and nobody else. About the person's own work, as the course hub's other messages to one person about their own place and work are (the placement email, the leaving note, the certificates), so it consults no notification preference. One call each.",
    2,
  ),
  "src/app/api/courses/runs/[runId]/feedback/send/route.ts#sendFeedbackBatch": T(
    "The call site of those emails: an admin's press of \"Send N emails\" on the programme's Overview, to the address on the account of each person the ticked feedback is about and nobody else, consulting nobody's notification row, as the certificates do not.",
  ),
  "src/app/api/courses/runs/[runId]/feedback/send/test/route.ts#sendFeedbackTest": T(
    "\"Send a test to me\" beside that button: the first person's email, marked as a test, to the address on the presser's own session and nobody else.",
  ),
  "src/lib/email/admissionEmails.ts#sendEmail": T(
    "The admissions template's send door, shared by five callers. It consults nothing itself; the two scheduled callers consult the courses row before they reach it and carry their own grid entries.",
  ),
  "src/lib/applications/decisionDay/deliver.ts#sendEmail": T(
    "The decision-day template's send door: You're in, Invitation and No offer this time, and the daily reminder that repeats an invitation. It consults nothing itself; the one scheduled caller consults the courses row before it reaches it and carries its own grid entry.",
  ),
  "src/lib/courses/facilitatorAsks/act.ts#sendEmail": T(
    "Asking somebody to facilitate: the answer to their own application, where they said they would like to (\"Would you facilitate a group on AGI Strategy?\"), one message to the one person an ask or a reminder names, and a rehearsal of one to the address on the session of whoever asks. One call, in the one helper every one of them goes through.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/remind/route.ts#sendFreeReminders": T(
    "Remind on a programme's Overview, pressed by its lead or an admin: the reminders below, one to each person the card names whose week is still theirs to add, each about their own place. One call, which loops over them.",
  ),
  "src/lib/applications/intakes/whenFree/ask.ts#sendEmail": T(
    "Ask N people on an intake's When people are free, pressed by its lead or an admin: one email to each person holding a place who has not yet confirmed their week and where they can get to (\"Two quick things before we place you in a group\"), about their own place, with a button to the page that asks it, as Publish's group email is owed to its person by the press; at most once a day and three times in all to one person for one course run, by a claim each. And the same email marked as a test to the address on the presser's own session, before the first press. Two calls.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/route.ts#sendFreeAsks": T(
    "The call site of Ask N people: once per press, after who may, the day, the test and the count on the button have been checked, looping over the people it names.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/test/route.ts#sendFreeAskTest": T(
    "\"Send a test to me\" before Ask N people: the email a person would get, marked as a test, to the address on the caller's own session and nobody else.",
  ),
  "src/lib/applications/intakes/placing/elsewhere.ts#sendEmail": T(
    "Ask if they can get elsewhere on an intake's placing board, pressed by its lead or an admin for one person with no group possible at their main campus: one email to that person (\"Can you get to another campus?\"), about their own place, with a button to the page where they tick where they can get to, as Ask N people's is owed to its person by the press; at most once a day and three times in all to one person for one course run, by a claim. And the same email marked as a test to the address on the presser's own session, before the first press. Two calls.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere/test/route.ts#sendElsewhereTest": T(
    "\"Send a test to me\" before Ask if they can get elsewhere: the email a person would get, marked as a test, to the address on the caller's own session and nobody else.",
  ),
  "src/lib/applications/intakes/byHand/email.ts#sendEmail": T(
    "Giving somebody a place on an intake by hand with \"Add and email\": one email to that person (\"You have a place on …\"), about their own place, with a button that only opens their own page, as an offer's email is owed to its person by the send. And \"Send them a link\": one email to the one address typed (\"Join NAISI\"), asking its owner to make an account so they can be added, at most once a day for one address and one course. And the test of either, before it can go from an intake: to the caller's own address alone, its subject marked as a test (\"You have a place\" as its two forms, one message each). Three calls.",
    3,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/test/route.ts#sendByHandTest": T(
    "The call site of \"Send me the … test\" in Add somebody: once per press, after who may, to the caller's own session address alone.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add/route.ts#sendAddedEmail": T(
    "The call site of \"Add and email\": once per press, after the place has been written, to the person given it alone.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/join-link/route.ts#sendJoinLink": T(
    "The call site of \"Send them a link\": once per press, after who may and the limit, to the one address typed.",
  ),
  "src/lib/courses/getReady/remind.ts#sendEmail": T(
    "Remind on a programme's Overview before its groups have met: one email to each person holding a place who sent the form with no week painted, about their own place (\"Tell us when you’re free for AGI Strategy\"), while that is still theirs to add, pressed by the programme's lead or an admin. Once a person a day, by a marker.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/ask/test/route.ts#sendAskTest": T(
    "\"Send a test to me\" before asking somebody to facilitate: the real email one person would get, marked as a test, to the address on the caller's own session and nobody else.",
  ),
  "src/lib/applications/freedPlaces/offer.ts#sendDecisionEmail": T(
    "A freed place offered after decision day: the answer to the person's own application (\"A place has come up\"), one message to each person a press offers a place to or whose email is still to go, and a rehearsal of one to the address on the session of the admin who asked. One call each.",
    2,
  ),
  "src/lib/applications/decisionDay/send.ts#sendDecisionEmail": T(
    "Decision day itself, one message per applicant after their result is published (or, on a later press, the one email an earlier press left owed), and a rehearsal of one email to the address on the session of whoever asked for it: an admin from Send decisions, or a programme's lead from its settings. One call each.",
    2,
  ),
  "src/lib/applications/handover/teamsTell.ts#sendEmail": T(
    "Telling each person in an incubator's teams which team they are in, its project and who else is in it: owed to them by the lead's press, as a placement is by Publish's, once for each team that is new to them or has changed; and a rehearsal of the first such email, marked as a test, to the address on the presser's own session and nobody else. One call each.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/tell/route.ts#sendTeamEmails": T(
    "The call site of those emails: the lead's or an admin's press of \"Tell everyone their team\", which consults nobody's notification row, as the placement email does not.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/tell/test/route.ts#sendTeamEmailTest": T(
    "\"Send a test to me\" beside that button: the first person's team email, marked as a test, to the address on the presser's own session and nobody else.",
  ),
  "src/lib/courses/certificates/send.ts#sendEmail": T(
    "Sending a programme's certificates: owed to each person its record says finished and to each of its facilitators by the lead's or an admin's press, one message a person carrying their own certificates, as a placement is owed by Publish's; and a rehearsal of the first such email, marked as a test, to the address on the presser's own session and nobody else. One call each.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/certificates/route.ts#sendCertificates": T(
    "The call site of those emails: the lead's or an admin's press of \"Send N certificates\", which consults nobody's notification row, as the placement email does not.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/certificates/test/route.ts#sendCertificateTest": T(
    "\"Send a test to me\" beside that button: the first person's certificate email, marked as a test, to the address on the presser's own session and nobody else.",
  ),
  "src/app/api/admissions/rounds/[roundId]/apply/route.ts#sendAdmissionEmail": T(
    "The receipt for starting an admissions application.",
  ),
  "src/app/api/admissions/rounds/[roundId]/apply/submit/route.ts#sendAdmissionEmail": T(
    "The receipt for submitting one, sent as the applicant presses submit.",
  ),
  "src/app/api/admissions/rounds/[roundId]/decide/route.ts#sendAdmissionEmail": T(
    "Appoint and decline: the decision on somebody's own application. One call each, on one lane.",
    2,
  ),

  // -- Transactional: things the person asked for by acting -----------------
  "src/lib/events/sendRsvpEmail.ts#sendEmail": T(
    "Every RSVP lifecycle message: submitted, confirmed, waitlisted, denied, changed, cancelled. Each one answers something the recipient just did.",
  ),
  "src/app/api/events/[id]/rsvp/route.ts#sendRsvpEmail": T(
    "The acknowledgement for an RSVP as it is made, and the note to an address that already holds one when a signed-out submission repeats it.",
    2,
  ),
  "src/app/api/events/[id]/rsvp/[rsvpId]/approve/route.ts#sendRsvpEmail": T(
    "The confirmation when an organiser approves that RSVP.",
  ),
  "src/app/api/events/[id]/rsvp/[rsvpId]/deny/route.ts#sendRsvpEmail": T(
    "The refusal when an organiser denies that RSVP instead of approving it.",
  ),
  "src/app/api/events/[id]/rsvp/[rsvpId]/cancel/route.ts#sendRsvpEmail": T(
    "The note to an attendee whose place or waiting-list place an organiser cancelled, and the note to the person moved up from the waiting list. Neither goes once the event has started.",
    2,
  ),
  "src/app/api/subscriptions/route.ts#sendEmail": T(
    "The confirmation link and the welcome that follows it. These CREATE the preference; gating them on it would make a subscription unconfirmable.",
    2,
  ),
  "src/app/api/subscriptions/confirm/route.ts#sendEmail": T(
    "The welcome sent when a confirmation link is followed. Same argument.",
  ),

  // -- Transactional: diagnostics addressed to the sender -------------------
  "src/app/api/admin/test-email/route.ts#sendEmail": T(
    "An admin mailing their own address to check the transport is alive.",
  ),
  "src/app/api/newsletter/[id]/send-test/route.ts#sendEmail": T(
    "A drafter mailing themselves the draft. Gating a rehearsal on the rehearser's own newsletter switch would hide the send they are trying to check.",
  ),
  "src/app/api/admin/application-emails/[templateId]/send-test/route.ts#sendEmail": T(
    "The application-template rehearsal, to the editor's own address.",
  ),
  "src/app/api/admin/course-emails/[templateId]/send-test/route.ts#sendEmail": T(
    "The course-template rehearsal, to the editor's own address.",
  ),
  "src/app/api/push/test/route.ts#sendPushToUid": T(
    "A member pushing to their own devices from the push card, to see whether the browser is really subscribed.",
  ),

  // -- Events row ----------------------------------------------------------
  "src/lib/email/eventAnnouncement.ts#sendEmail": G(
    "events",
    "The `we have published a new event` announcement. `addressesForSend` applies the events email cell and the per-address routing in one answer, and the junction row is the opt-in that put the recipient on the list.",
  ),
  "src/lib/email/eventAnnouncement.ts#sendPushToRowAudience": G(
    "events",
    "The same announcement's push leg. Opt-in on both columns and asked separately: a member can hold the email row and refuse the notification. The enumeration is shared with the newsletter's, so the row is read inside the helper.",
    "src/lib/push/rowAudience.ts",
  ),
  "src/app/api/events/[id]/publish/route.ts#sendEventAnnouncement": G(
    "events",
    "Publishing an event, which is the one moment the events row sends anything. Stamped `announcedAt` under the same claim that publishes, so it happens once. This is the INLINE path, taken while the `event-announcements` job is switched off.",
    "src/lib/email/eventAnnouncement.ts",
  ),
  "src/lib/email/eventAnnouncement.ts#sendAnnouncementToRecipient": G(
    "events",
    "One recipient's copy of the announcement, factored out so the inline path and the queued job send the same message. The row is consulted upstream of it, in the audience resolver in this same file, which is where `addressesForSend` applies the events email cell.",
  ),
  "src/lib/scheduler/jobs/eventAnnouncements.ts#sendAnnouncementToRecipient": G(
    "events",
    "The queued announcement's email leg: the same per-recipient sender the publish request calls, one recipient per marker so the run survives a tick boundary. The audience it walks came from `resolveAnnouncementAudience`, which applied the events email cell.",
    "src/lib/email/eventAnnouncement.ts",
  ),
  "src/lib/events/invitations.ts#sendEmail": G(
    "events",
    "An event for chosen people's invitation to somebody it is not a programme notice for (src/lib/events/invitations.ts): everybody chosen when the event is part of no programme, and everybody but the people holding a place on its programme when it is. Read off their events row, the announcement's row, by the picker's one resolver (`resolveAudience`, which asks `wantsCategory` and `addressesForSend`), with the events channel's unsubscribe link. Somebody who said no is still invited, on their Home, and not emailed. Never its author. Email only: no push leg.",
    "src/lib/audience/resolve.ts",
  ),
  "src/lib/events/invitations.ts#sendNotice": N(
    "An event for chosen people that is part of a programme: its invitation to each person holding a place on that programme, whatever their settings, as the privacy policy's Events for chosen people says, with the marker (surface event-invitation) and the lane's caps. Only that programme's lead or an admin may make an event part of it. Once a person, claimed by their document on the event's list. Never its author. Email only: no push leg.",
  ),
  "src/lib/scheduler/jobs/eventAnnouncements.ts#sendPushToUid": G(
    "events",
    "The queued announcement's push leg. It cannot reuse `sendPushToRowAudience`, whose dispatch loop is request-shaped, so it enumerates the owners through the shared `rowPushOwners` and reads the events push cell itself, per account, with `wantsPushFor`.",
  ),

  // -- The notice lane -----------------------------------------------------
  "src/lib/email/notice.ts#sendEmail": N(
    "The lane's email door itself: it renders the marker, stamps `kind: \"notice\"` and the surface on the receipt, and passes no unsubscribe option, then hands the message to the one send chokepoint.",
  ),
  "src/lib/push/noticeNotifications.ts#sendPushToUid": N(
    "The lane's push door: the one push in the estate that reads no preference, because a notice reaches its audience on both channels whatever their grid says.",
  ),
  "src/app/api/events/[id]/broadcast/route.ts#sendNotice": N(
    "The attendee broadcast, and the post-publish change notice EventEditor sends through it. An organiser addressing the people who signed up for their event.",
  ),
  "src/app/api/events/[id]/broadcast/route.ts#sendNoticePush": N(
    "The notification beside that broadcast, to every attendee with an account. A member with no device gets the email alone.",
  ),
  "src/app/api/events/[id]/cancel/route.ts#sendNotice": N(
    "The cancellation to everybody holding a place. The clearest case the class has: a preference switch must not be why somebody turns up to an empty room.",
  ),
  "src/app/api/events/[id]/cancel/route.ts#sendNoticePush": N(
    "The notification beside the cancellation, which is the leg most likely to be read in time to matter.",
  ),
  "src/app/api/courses/groups/[groupId]/email/route.ts#sendCourseGroupEmail": N(
    "The group composer: a facilitator writing to their own room. The wrapper picks the lane (a test send stays transactional and marked `course-test`), which is why the class assertion runs against this route rather than the wrapper's module.",
  ),
  "src/app/api/courses/groups/[groupId]/email/route.ts#sendNoticePush": N(
    "The notification beside the group email. Not sent on the test lane: a rehearsal is addressed to its own sender.",
  ),
  "src/app/api/courses/groups/[groupId]/notice/route.ts#sendNotice": N(
    "The room-change notice, the estate's first preference bypass. Its own 10-a-day per-group counter is now claimed through the lane's shared claimer, with no hourly window, because decision 8 requires it to survive a double-change evening.",
  ),
  "src/app/api/courses/groups/[groupId]/notice/route.ts#sendNoticePush": N(
    "The notification beside the room notice. A room change on a lock screen an hour before the session is the whole point of that lane.",
  ),
  "src/app/api/courses/runs/[runId]/email/route.ts#sendNotice": N(
    "The run composer's second lane, taken when the sender ticks `send as an important notice`. Same gate and same cap; the audience is everybody holding a place on the run whose group has gone out (`resolveNoticeAudience`), whatever they unsubscribed from and whatever their courses row says.",
  ),
  "src/app/api/courses/runs/[runId]/updates/route.ts#sendNotice": N(
    "An update's email: a programme's lead, an admin or a group's facilitator writing to everyone on the run, one group or its facilitators about the programme they are on, the update also kept on the programme page. It goes to everybody holding a place in its audience whose group has gone out (`resolveNoticeAudience`), whatever they unsubscribed from and whatever the courses row says, with the marker, through the suppression list. Email only: no push leg.",
  ),
  "src/app/api/courses/runs/[runId]/updates/route.ts#sendEmail": T(
    "\"Send a test to me\" on the update composer: the update's own email, marked [TEST], to the address on the presser's own account and nobody else. Nobody's preference is passed over and nothing is posted, so it is no notice.",
  ),
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts#sendNotice": N(
    "Telling people about a change to a live week, a choice the editor makes after a save and never automatic: the programme's lead or an admin telling the people who have started the week, everyone it is open for, or everyone on the programme, about the programme they are on. It goes to those of the run's people holding a place whose group has gone out (`resolveNoticeAudience`), whatever they unsubscribed from and whatever the courses row says, never to the presser and never with a meeting link, with the marker (surface course-run), under the lane's caps. Email only: no push leg.",
  ),
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts#sendEmail": T(
    "\"Send me a test first\" beside that notice: the notice's own email, marked [TEST], to the address on the presser's own account and nobody else. Nobody's preference is passed over and nobody is told, so it is no notice.",
  ),
  "src/app/api/courses/runs/[runId]/email/route.ts#sendNoticePush": N(
    "The notification beside that notice. The ordinary announcement lane has no push leg at all, deliberately: a scheduled cohort mail that also buzzed every phone is how people turn notifications off for good.",
  ),
  "src/lib/courses/sessionChange/roomNotice.ts#sendNotice": N(
    "One week's room set, changed or taken off from the week's rooms page with Tell the group on, told by the room-only change route itself once the room is written: one message to each of the people in the group for that week and its facilitators with standing, never the presser, whatever their settings, with the marker (surface course-group), the count on the button checked and the update lane's windows for the group claimed before anything changes, the update also kept on the programme page. Never a meeting link. Email only: no push leg.",
  ),
  "src/lib/courses/termRoomsEmail/send.ts#sendNotice": N(
    "A group's rooms for the rest of term, sent only by a press on the term's rooms page by an admin or the programme's lead: one message to each person whose place belongs to the group in a week of a session still to come (Publish has told them their group, never somebody only visiting it) and to its facilitators with standing, never the presser, whatever their settings, with the marker (surface course-group), the count on the button checked and the group's and the presser's daily limits claimed before anything goes. Saving rooms never sends it. Never a meeting link. Email only: no push leg.",
  ),
  "src/lib/courses/groupChange/notice.ts#sendNotice": N(
    "A change to a group's regular time or room, told by the person who made it (an admin, the programme's lead, or a run's track lead for the time): one message to each of the group's told people and its facilitators with standing, never the presser, whatever their settings, with the marker (surface course-group), the count on the button checked and a group's ten-a-day counter claimed before anything changes. Never a meeting link. Email only: no push leg.",
  ),
  "src/app/api/courses/groups/[groupId]/session/regular/route.ts#sendGroupChangeNotice": N(
    "A new regular time from a week onwards, told to the group with \"Can you make this time?\" for the people holding a place: the people running the programme telling the people on it something they need in order to take part.",
    1,
    "src/lib/courses/groupChange/notice.ts",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts#sendGroupChangeNotice": N(
    "A room set or changed, told to the group only when the press asks: where they meet, from the programme's lead or an admin.",
    1,
    "src/lib/courses/groupChange/notice.ts",
  ),
  "src/lib/email/coverGivenEmail.ts#sendEmail": T(
    "The door of the one email to somebody an admin or a programme's lead gave one session's register, check-in and report to (\"You're covering Group E today at 4pm\"): to that person alone, about a session handed to them, so no setting of theirs switches it off. The suppression list still holds it back. Never a meeting link.",
  ),
  "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#sendCoverGivenEmail": T(
    "Giving one session to somebody covering: the one email they are sent, to them alone, about the session handed to them, through its door (`src/lib/email/coverGivenEmail.ts`). Never the presser, never the group.",
  ),
  "src/lib/email/excusedEmail.ts#sendEmail": T(
    "The door of the emails of a request to be excused: approved, to the person with the reply and to each of the group's facilitators without the reason; declined, to the person with the reply; a reply without a decision, to the person; and a new request, to each admin who decides them and has not switched it off on the Requests page. A request to go to another session uses the same door for its alert, its decline and its reply without deciding. Each is about a request the person made, a line of a register the facilitator takes, or a request the admin decides, so no row of the grid switches it off; the suppression list still holds it back. Never the reason, never a meeting link.",
  ),
  "src/lib/courses/excused/alert.ts#sendExcusedEmail": T(
    "A request to be excused, to go to another group's session for a week, or to change group for good, has arrived: one email to each admin who decides them, once the request is written, through its door (`src/lib/email/excusedEmail.ts`). It is owed to the admins who decide these, as the reminder to a group's facilitators is owed to them, so no row of the profile grid gates it; the admin's own switch on the Requests page does (`users/{uid}.requestEmails.excused`, on unless a stored false; for a message to the team `requestEmails.team`, off unless a stored true, and never what they wrote), and the suppression list still holds it back. Never the person asking or a facilitator; a course's standing lead only for a message to the team sent from an asked-again card, under their own switch on the Requests page, which for a lead is on unless a stored false; never the reason, never a meeting link.",
  ),
  "src/lib/email/teamAskEmail.ts#sendEmail": T(
    "The door of the team's reply to a message somebody sent from Ask the team (\"About your message to the team\"), with its own kind in the log (`team-reply`): one email to the person who sent it, with the reply. It answers something the person did, so no row of the grid switches it off; the suppression list still holds it back. Never their own message, and the one link is their own page on this site.",
  ),
  "src/lib/courses/teamAsk/decide.ts#sendTeamReplyEmail": T(
    "An admin replying to a message to the team, or that course's standing lead replying to one an asked-again card sent, through its door (`src/lib/email/teamAskEmail.ts`): once the reply is stored and the message closed, one email to the person who sent it, at their own account's address, with the reply. It answers something the person did, so no row of the profile grid gates it; the suppression list still holds it back. Taking a message emails nobody; sending one emails the admins who switched it on (`src/lib/courses/excused/alert.ts`). Never their own message, never a link the site did not build.",
  ),
  "src/lib/email/joiningOnlineEmail.ts#sendEmail": T(
    "The door of the email that tells a group's facilitators somebody in the group is joining a session online (\"Daniel Kim is joining week 2 online\"), with its own kind in the log (`course-joining-online`). It is about a session its reader runs, so no row of the grid switches it off; the suppression list still holds it back. Never a meeting link: the one link is the group's page on this site.",
  ),
  "src/lib/courses/joiningOnline/tell.ts#sendJoiningOnlineEmail": T(
    "Somebody pressed Joining online for a session: one email to each of the group's facilitators with standing and an address, never the person who said it, once per person per session (decided by the press's own transaction and stamped on the register as `onlineEmailed`), after the word is written, through its door (`src/lib/email/joiningOnlineEmail.ts`). It is about a session its reader runs, so no row of the profile grid gates it; the suppression list still holds it back. Taking the word back emails nobody. Never a meeting link.",
  ),
  "src/lib/email/moveEmail.ts#sendEmail": T(
    "The door of the three emails of a move to another group for good made mid-term (\"You’re moving to Group F\", \"Leo Park joins Group F from week 3\", \"Leo Park leaves Group C from week 3\"), with its own kind in the log (`course-move`). Each is about the reader's own place or a group the reader runs, so no row of the grid switches it off; the suppression list still holds it back. Never the reason for the move and never a meeting link: the one link is a page on this site.",
  ),
  "src/lib/courses/staffMove/save.ts#sendMoveEmail": T(
    "An admin or the programme's lead moved somebody to another group for good, mid-term, or an admin approved the person's own request to change group (the same writer and the same emails, the person's with the approved first sentence and the reply): once the move has committed, one email to the person, one to each of the new group's facilitators and one to each of the old group's, each with standing and an address, never the person moved twice and never whoever pressed, exactly the people the transaction counted and the button said. It is about the reader's own place or a group the reader runs, so no row of the profile grid gates it; the suppression list still holds it back. Never the reason, never a meeting link.",
  ),
  "src/lib/applications/intakes/decide/groupAsks.ts#sendMoveEmail": T(
    "The course's lead or an admin moved somebody to the group they asked for, from week 2 on, when Send groups no longer names them to it: once the move, the person's own email and the told stamp are done, one email to each of the new group's facilitators with standing and an address, in a People-tab move's own words (\"Leo Park joins Group F from week 3\"), each claimed first on Send groups' own \"Who has joined\" marker so it goes once; never to the group left, never the person, never whoever pressed. It is about a group the reader runs, so no row of the profile grid gates it; the suppression list still holds it back. Never the reason, never a meeting link.",
  ),
  "src/lib/email/visitEmail.ts#sendEmail": T(
    "The door of the emails of a one-week visit to another group's session (\"You’re going to Group I’s session on Wed 11 Nov\", \"Daniel Kim is joining Group I for week 2\", \"Daniel Kim is at Group I for week 2\", \"Daniel Kim’s visit to Group I for week 2 is off\", \"Your visit to Group I for week 2 is off\"), with its own kind in the log (`course-visit`). Each is about the reader's own place or a group the reader runs, so no row of the grid switches it off; the suppression list still holds it back. Never the reason for the visit and never a meeting link: the one link is a page on this site.",
  ),
  "src/lib/courses/visit/save.ts#sendVisitEmail": T(
    "An admin or the programme's lead arranged a one-week visit for somebody, or an admin approved the person's own request for one (the same writer and the same emails, the person's with the approved first sentence and the reply), or called one off, or the person cancelled their own: once it has committed, one email to the person (only when staff pressed), and one to each facilitator of the host group and of the group they belong to that week, each with standing and an address, never the person among them and never whoever pressed, exactly the people the transaction counted and the button said. It is about the reader's own place or a group the reader runs, so no row of the profile grid gates it; the suppression list still holds it back. Never the reason, never a meeting link.",
  ),
  "src/lib/email/takenOffEmail.ts#sendEmail": T(
    "The door of the two emails of taking somebody off a run (\"Your place on AGI Strategy has ended\" to the person, \"Rahul has left Group C\" to each facilitator of the group Publish had told them about), with its own kind in the log (`course-taken-off`). The person's is a decision about their own place, the same class as a decision on their own application, and each facilitator's is about a group the reader runs, the precedent of the move's email to the old group's facilitators; so no row of the grid switches either off, and the suppression list still holds them back. No link, never a reason, and no reply-to of its own: replies reach the site's own address.",
  ),
  "src/lib/courses/takeOff/send.ts#sendTakenOffEmail": T(
    "An admin, the programme's lead or a run's track lead took somebody off the run (the card's menu on People in groups, or Remove on the older allocation board, both behind the same sheet): once the removal has committed, one email to the person, and one to each facilitator of their group, with standing and an address, only when Publish had told them their group, never the person twice and never whoever pressed, exactly the people the transaction counted and the button said. The line staff may type goes in the person's email alone. A decision about the reader's own place, or a change to a group the reader runs, so no row of the profile grid gates it; the suppression list still holds it back. The visits it calls off go through the visit's own door, as before.",
  ),
  "src/lib/courses/excused/decide.ts#sendExcusedEmail": T(
    "An admin deciding or replying to a request to be excused, through its door (`src/lib/email/excusedEmail.ts`): approving one week emails the person, with the reply, and, while the register says excused, each of the group's facilitators with standing, never the reason and never the presser; declining one week emails the person, with the reply; a reply without deciding emails the person. Withdrawing and waiting email nobody; asking emails the admins (`alert.ts`).",
    4,
  ),
  "src/lib/courses/moveRequest/decide.ts#sendExcusedEmail": T(
    "An admin declining or replying to a person's request to change group for good, through the door of requests to be excused (`src/lib/email/excusedEmail.ts`): declining emails the person, with the reply; a reply without deciding emails the person. Both are about a request the person made, so no row of the profile grid gates them; the suppression list still holds them back. Approving sends through the staff move's own door (`src/lib/courses/staffMove/save.ts`); asking emails the admins (`src/lib/courses/excused/alert.ts`); withdrawing, dismissing and a request that goes by itself email nobody. Never the person's own words, never a meeting link.",
    2,
  ),
  "src/lib/courses/visitRequest/decide.ts#sendExcusedEmail": T(
    "An admin declining or replying to a person's request to go to another group's session for a week, through the door of requests to be excused (`src/lib/email/excusedEmail.ts`): declining emails the person, with the reply; a reply without deciding emails the person. Both are about a request the person made, so no row of the profile grid gates them; the suppression list still holds them back. Approving sends through the visit's own door (`src/lib/courses/visit/save.ts`); asking emails the admins (`src/lib/courses/excused/alert.ts`); withdrawing, dismissing and a request that closes by itself email nobody. Never the person's own words, never a meeting link.",
    2,
  ),
  "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#sendGroupChangeNotice": N(
    "The optional notice that somebody else is running a session (\"Ola is running today's session\"), off unless ticked: the people running the programme telling the group's told people who is running their session, never the presser and never the person given it, with the count on the tick checked first and the group's ten-a-day counter claimed. Never the reason, never a meeting link. Email only: no push leg.",
    1,
    "src/lib/courses/groupChange/notice.ts",
  ),
  "src/lib/courses/nextWeekEmail.ts#sendNotice": N(
    "\"Week N is open\" to one group, the one send both of its lanes go through: the register's push while it is not on its schedule (and an admin's resend), and the `courses-next-week-email` job 6 days before each session while it is. It was next week's email, a grid send that honoured the courses row and the cohort list's unsubscribe; it is now the people running the programme telling everybody holding a place in the group (`resolveNoticeAudience`) what this week is, whatever they unsubscribed from, with the marker (surface course-week). Once per group per session, by the group's claim. Email only: no push leg. An explainer an admin scheduled at the start of the session is a line in it, read when it is built, so it rides this notice and never sends one of its own: a group whose email has gone is told on its tickets alone.",
  ),
  "src/app/api/courses/groups/[groupId]/attendance/push/route.ts#sendNextWeekEmail": N(
    "Pushing a register while \"Week N is open\" is not on its schedule, and an admin's resend on a finished register: the group's email about its next session, sent as the notice it is.",
    1,
    "src/lib/courses/nextWeekEmail.ts",
  ),
  "src/lib/scheduler/jobs/nextWeekEmail.ts#sendNextWeekEmail": N(
    "The `courses-next-week-email` job: \"Week N is open\" to each group 6 days before each session at 9am, sent as the notice it is.",
    1,
    "src/lib/courses/nextWeekEmail.ts",
  ),
  "src/lib/scheduler/jobs/weekReminders.ts#sendNotice": N(
    "The reminders 3 days and 1 day before a session (`courses-week-reminders`): one email to each person due at it (holding a told place in the group for the session's week, never a facilitator), with that week's day, time and place, how to say they can't make it, what a certificate needs where the run has a rule, and what is left of their week if anything is, whatever their courses row says or which list they left (privacy v21, \"Reminders\": part of running the programme, so the settings don't switch them off), with the marker (surface course-week-reminder). Somebody whose excusal for the session stands, or who said they can't make it, is sent only what is left of the week, and nothing when nothing is. One per person per reminder, by a scheduler marker. Never a meeting link. Email only: no push leg.",
  ),
  "src/lib/courses/askAgain/email.ts#sendEmail": T(
    "A piece of somebody's work asked for again (`POST /api/courses/runs/[runId]/asked-again`): one email to the person asked alone, at their account's address, saying who asked, why, what is wanted and by when, after the ask is written. About their own work and owed to them by the press, as the feedback email is: no row consulted, no marker. A failed send never fails the press.",
  ),
  "src/app/api/courses/runs/[runId]/asked-again/route.ts#sendAskEmail": T(
    "The press that asks for a piece again (\"Ask for a new version\"): its one email to the person asked, after the ask is written (`sendAskEmail`).",
  ),
  "src/lib/scheduler/jobs/askedAgainReminders.ts#sendNotice": N(
    "The one reminder of a piece asked for again (`courses-asked-again-reminders`, switched off until an admin turns it on): the day before the day wanted, from 9am until 6pm in London, to the one person asked, while the ask is still the latest, nothing has been handed in after it, their seat is live and told and the run takes work; part of running the programme, as the reminders before a session are, so the settings don't switch it off, with the marker (surface course-asked-again-reminder). Once per ask, claimed on its own record. Email only: no push leg.",
  ),
  "src/lib/courses/groupWeekWork/remind.ts#sendNotice": N(
    "Remind by hand (`POST /api/courses/groups/[groupId]/remind`): somebody who reads the group's work (its facilitators, the programme's lead, admins; never a run's track lead by that alone) reminding each person holding a told place whose week is not done, before its session or after it (privacy v17, \"Reminders\": \"the people running your group may remind you about a week that isn't done\"), whatever their settings, with the marker (surface course-week-remind-by-hand, its own: its line names the week, \"our records show week 1 isn't done\", and its labels say it was by hand). Never anybody who facilitates a live group of the run, never the presser, never anybody whose week is done or who joined after its session. The lane's caps (3 an hour per presser and audience, 10 a day per group), the count on the button checked first, and a retry of the same press sending nothing more. Never a meeting link. Email only: no push leg.",
  ),
  "src/app/api/courses/groups/[groupId]/remind/route.ts#sendHandReminders": N(
    "Remind by hand, pressed on a group's page or its facilitators' page: the reminders the route has counted, capped and checked, sent as the notice they are.",
    1,
    "src/lib/courses/groupWeekWork/remind.ts",
  ),
  "src/lib/surveys/sending.ts#sendNotice": N(
    "A programme survey and its reminder (docs/surveys.md): an admin writing to everybody holding a place on the programme the survey is about, each with their own link, whatever their courses row says, with the marker and the lane's caps. Email only: no push leg.",
  ),
  "src/lib/surveys/events/sending.ts#sendNotice": N(
    "The survey after an event, its email to people who came since and its reminder (docs/surveys.md): an admin writing to the people who came to the event or everybody whose place was confirmed, each with their own link, whatever their events row says, with the marker (surface event-survey) and the lane's caps. A guest's and a walk-in's go to the address they gave the event. Since November 2026 the same presses, with no button, for a survey its event's Survey after step set up: an organiser's Send it now and the event-surveys job (`sendSurveyAfter`, below), and the one question to the people who had a place and weren't checked in. Email only: no push leg.",
  ),
  "src/lib/surveys/events/setUp.ts#sendSurveyAfter": N(
    "The first email of a survey its event set up, and the one question beside it to the people who had a place and weren't checked in (docs/surveys.md, \"Surveys after events\"): pressed by an event's author, a collaborator or an admin (Send it now, on the event's Survey after tab), or by the event-surveys job when it is due. The organisers and the job run the event, so it reaches the people who came or had a place whatever their events row says, as the admins' press does, with the marker (surface event-survey). The job's press takes no slot under the caps: its scheduler marker claims it once. Email only: no push leg.",
    2,
    "src/lib/surveys/events/sending.ts",
  ),
  "src/lib/scheduler/jobs/eventSurveys.ts#sendSurveyAfter": N(
    "The event-surveys job's one reminder, 3 days after a survey its event set up went, to the people it reached who haven't answered, and to the people asked the question about not coming who haven't: sent as the survey was, a notice (surface event-survey), signed by the event's author, once per survey by a scheduler marker. Email only: no push leg.",
    2,
    "src/lib/surveys/events/sending.ts",
  ),
  "src/lib/surveys/blanksStore.ts#sendNotice": N(
    "The questions somebody left blank on a survey they sent (docs/surveys.md): an admin's press, for that one person, sending a link of their own to just those questions, whatever their grid says, as the survey's own email did, with the marker (surface survey-blanks). Never in bulk and never on its own; one person a press, at most three a day, and the lane's hourly cap per admin. Email only: no push leg.",
  ),
  "src/lib/surveys/checkIns/open.ts#sendNotice": N(
    "The check-in at the end of a session (docs/surveys.md, \"Check-ins\"): a group's facilitator, or an admin, opening it from the register (or late, an admin alone, from the programme's Check-ins view), which emails each person the register marks at that session, never the group's facilitators, a link of their own, whatever their courses row says, with the marker (surface course-check-in). Once per session, by the check-in's own claim; two a day per group, and at most the register's forty. Its one reminder is the job's below; somebody marked there later is reached with no email when they are marked. Email only: no push leg.",
  ),
  "src/lib/surveys/checkIns/remind.ts#sendNotice": N(
    "The check-in's one reminder, at 9am the day after its session (docs/surveys.md, \"Check-ins\"): to each person it reached who has not sent it while it is open, a check-in opened on its session's own day, whose seat on the run is still live and told, with their own link, whatever their courses row says, with the marker (surface course-check-in-reminder). About their own programme, like the reminders before a session. Once a person, by a scheduler marker. Email only: no push leg.",
  ),
  "src/lib/scheduler/jobs/surveyCheckInReminders.ts#sendCheckInReminder": N(
    "The `surveys-check-in-reminders` job, which ships switched off: the check-in's one reminder the morning after, sent as the notice it is, one person at a time, each claimed by their own scheduler marker first.",
    1,
    "src/lib/surveys/checkIns/remind.ts",
  ),
  "src/lib/surveys/checkIns/facilitatorReminder.ts#sendEmail": T(
    "Remind on a programme's Check-ins view, an admin's press: one email to each of a group's live facilitators (standing behind the role, with an address, not on the do-not-email list) that a session's check-in has not been opened or its register is not finished, with the way to the register. About the session they facilitate, owed to them by the press, so it reads no notification row and is no notice. Once a session a London day, by a marker claimed first.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind/route.ts#sendFacilitatorReminder": T(
    "Remind on a programme's Check-ins view, pressed by an admin with the number it emails on the button: the reminder above, to the group's live facilitators and nobody else. One call, which loops over them.",
  ),
  "src/app/api/events/[id]/survey-after/test/route.ts#sendEmail": T(
    "\"Send a test to me\" beside Send it now on an event's Survey after tab: the survey's email, marked [TEST], to the address on the presser's own session and nobody else. Nobody's preference is passed over, so it is no notice.",
  ),
  "src/app/api/surveys/[surveyId]/test/route.ts#sendEmail": T(
    "\"Send a test to me\" under a survey's email or its reminder: the email, marked [TEST], to the address on the presser's own session and nobody else. Nobody's preference is passed over, so it is no notice.",
  ),

  // -- Messages (docs/messages.md) -----------------------------------------
  // One composer, two lanes, one per send and never a mix: the picker decides
  // which (`wholeMode` in src/lib/audience/kind.ts), each person carries it,
  // and the route sends each person through the door their class names.
  "src/app/api/messages/route.ts#sendNotice": N(
    "A message that goes as a programme notice: every tag is about running a programme and the writer (an admin, a programme's lead or a group's facilitator) runs everybody it reaches, so it reaches them whatever their settings, with the marker (surface messages), no unsubscribe link and the lane's caps. Email only, but for the pushes below.",
  ),
  "src/app/api/messages/route.ts#sendNoticePush": N(
    "The notification beside a programme notice to one group or to one programme's people, and beside nothing else in Messages (`pushTargetOf`): those sends are the group email and the cohort email's important notice Messages took over from a run's pages, and keep the push each made (the group's name and its page; the course's title and the run's home), to each person reached with an account and each whose every address bounced, never the writer. Through the lane's push door, which reads no preference.",
  ),
  "src/app/api/messages/route.ts#sendEmail": G(
    ["newsletter", "events", "courses"],
    "A message that goes by their settings: the one row of the grid its writer chose (or the tags suggest), never a mix of two. An account is asked through `wantsCategory` and addressed through `addressesForSend` inside the picker's resolution, which this route sends exactly; a guest's yes is their own subscription to that row's list. Every message carries the link that unsubscribes them from the row, and the RFC 8058 headers. Email only: no push leg.",
    "src/lib/audience/resolve.ts",
  ),
  "src/lib/email/missedWeekEmail.ts#sendEmail": T(
    "The door of the email that tells a group's facilitators somebody in the group will miss a session (\"Ines Halvorsen can’t make week 2’s session\"), on an intake's course, with its own kind in the log (`course-missed-week`). It is about a session its reader runs, so no row of the grid switches it off; the suppression list still holds it back. Never a reason: none is asked for or kept. The one link is the group's page on this site.",
  ),
  "src/lib/courses/fourChoices/missedWeekTell.ts#sendMissedWeekEmail": T(
    "Somebody on an intake's course pressed Can't make it for a session: one email to each of the group's facilitators with standing and an address, never the person who said it, when the press writes their line, after its transaction, through its door (`src/lib/email/missedWeekEmail.ts`). Only of somebody named to the group's facilitators. It is about a session its reader runs, so no row of the profile grid gates it; the suppression list still holds it back. Saying it again and taking it back email nobody; a course a combined form names sends nothing.",
  ),
  "src/app/api/messages/test/route.ts#sendEmail": T(
    "\"Send a test to me\" in Messages: the message, marked [TEST], to the address on the presser's own account and nobody else, with no marker and no unsubscribe link. Nobody's preference is passed over, so it is no notice, and it reads no row.",
  ),
  "src/lib/courses/facilitating/addEmail.ts#sendEmail": T(
    "Adding somebody as a facilitator of an intake's course by hand with \"Add and email {Name}\", or \"Ask for their availability\" from the list of facilitators with no group: one email to that person (\"You’re a facilitator for …\"), about their own standing as a facilitator, asking when they are free and which campuses they can get to, with a button to their own page for it; only while their availability is needed and at most once a London day, by a claim on the standing. And its test, before it can go from an intake: to the caller's own address alone, its subject marked as a test. Two calls.",
    2,
  ),
  "src/lib/courses/facilitating/add.ts#sendAvailabilityAsk": T(
    "The two call sites of the email to somebody added as a facilitator by hand: after the add's commit with the box ticked, and \"Ask for their availability\", each to that one person alone.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/test/route.ts#sendFacilitatorAddedTest": T(
    "The call site of \"Send me the “You’re a facilitator” test\" in Add a facilitator: once per press, after who may, to the caller's own session address alone.",
  ),
  "src/lib/courses/facilitating/invitationEmail.ts#sendEmail": T(
    "An invitation to facilitate an intake's course (\"Would you facilitate … this term?\"), from \"Invite and email {Name}\", or its reminder (the same email with one line above it) from \"Remind {Name}\" and then \"Email {Name}\": one email to that one person, about their own invitation, with a button to their own page for it; a reminder only while it waits for an answer, at most three, twelve hours apart. And its test, before it can go from an intake: to the caller's own address alone, its subject marked as a test. Two calls.",
    2,
  ),
  "src/lib/courses/facilitating/invite.ts#sendInvitationEmail": T(
    "The two call sites of the invitation to facilitate: after the invitation's commit, and a reminder after its claim, each to that one person alone.",
    2,
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/test/route.ts#sendInvitationTest": T(
    "The call site of \"Send me the “Would you facilitate” test\" in Invite somebody to facilitate: once per press, after who may, to the caller's own session address alone.",
  ),
  "src/lib/courses/facilitating/applicationEmails.ts#sendEmail": T(
    "A decision on somebody's application to facilitate an intake's course: one email to that person, \"You're facilitating …\" (made a facilitator, with a button to their own Home) or \"Your application to facilitate …\" (told no, with the decider's note when there is one), about their own application, once, from the press that wrote the decision, and only once a test of its words for that intake is on record. And its test: to the caller's own address alone, its subject marked as a test. Two calls.",
    2,
  ),
  "src/lib/courses/facilitating/applicationDecide.ts#sendFacilitatorDecisionEmail": T(
    "The one call site of a decision's email, shared by the decision and by Send the email again: after the transaction that claimed it on the application's record commits, to the one person whose application it is, at their account's own address. Send the email again sends the same email for the decision on the record, only while it has not gone and no claim on it stands.",
  ),
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/test/route.ts#sendFacilitatorDecisionTest": T(
    "The call site of \"Send a test to yourself\" on the decision panel and the list of co-facilitators: once per press, after who may, to the caller's own session address alone.",
  ),
  "src/lib/courses/facilitating/coFacilitatorEmails.ts#sendEmail": T(
    "A co-facilitator's own two emails, each to that one person at their account's address: the confirmation of their own answer to an offer to co-facilitate (\"You’re co-facilitating …\" or \"Your place on …\"), sent by their own press; and \"Your part in …\" when an admin or the course's lead puts them back to a participant, always sent, once its test for the intake is on record. About their own place. Two calls.",
    2,
  ),
  "src/lib/courses/facilitating/coFacilitatorAnswer.ts#sendCoFacilitatorAnswerEmail": T(
    "The one call site of the confirmation of an answer to an offer to co-facilitate: after the transaction that wrote the answer commits, to the person who answered, at their account's own address, once, since a second answer is refused.",
  ),
  "src/lib/courses/facilitating/coFacilitatorPutBack.ts#sendPutBackEmail": T(
    "The one call site of \"Your part in …\": after the transaction that ended the co-facilitator's standing commits, to that one person at their account's own address, once per press, and a second press is refused as put back already.",
  ),
};

// ---------------------------------------------------------------------------
// 4. Both directions
// ---------------------------------------------------------------------------

describe("every send in the tree declares its class", () => {
  test("the walk found the tree", () => {
    // A scanner that silently found nothing would pass every assertion below.
    assert.ok(SOURCE_BY_FILE.size > 200, `only ${SOURCE_BY_FILE.size} source files walked`);
    assert.ok(FOUND.size > 50, `only ${FOUND.size} call sites found`);
  });

  test("no call site is unregistered", () => {
    const missing = [...FOUND.keys()].filter((key) => !(key in REGISTRY)).sort();
    assert.deepEqual(
      missing,
      [],
      "these sends do not say which class they are. Add each to REGISTRY in " +
        "tests/notification-classification.test.mjs with a class and a reason:\n" +
        missing.map((key) => `  ${key}`).join("\n"),
    );
  });

  test("no registered file has grown a send nobody classified", () => {
    // The direction a Set could not see. A key that only has to EXIST covers
    // the first send in a file and nothing after it, and a sender module is
    // the likeliest place the second one lands.
    const moved = [];
    for (const [key, found] of FOUND) {
      const entry = REGISTRY[key];
      if (!entry) continue;
      const expected = entry.calls ?? 1;
      if (found !== expected) moved.push({ key, expected, found });
    }
    assert.deepEqual(
      moved,
      [],
      "these files call a tracked send a different number of times than the " +
        "registry says. If the new call is a new message, say which class it " +
        "is in its entry's reason; then update `calls`:\n" +
        moved
          .map(({ key, expected, found }) => `  ${key}: registered ${expected}, found ${found}`)
          .join("\n"),
    );
  });

  test("no registry entry names a call site that has gone", () => {
    const stale = Object.keys(REGISTRY).filter((key) => !FOUND.has(key)).sort();
    assert.deepEqual(
      stale,
      [],
      "these registry entries describe sends the tree no longer has. Delete " +
        "them, or fix the path if the file moved:\n" +
        stale.map((key) => `  ${key}`).join("\n"),
    );
  });

  test("every entry is well formed", () => {
    const ROWS = ["newsletter", "events", "courses", "tasks"];
    for (const [key, entry] of Object.entries(REGISTRY)) {
      assert.ok(
        ["grid", "transactional", "notice"].includes(entry.class),
        `${key} has no class`,
      );
      assert.equal(typeof entry.reason, "string", `${key} has no reason`);
      assert.ok(entry.reason.length > 40, `${key}'s reason is too short to be one`);
      assert.ok(
        Number.isInteger(entry.calls) && entry.calls >= 1,
        `${key} has no call count`,
      );
      if (entry.class === "grid") {
        // A list, checked element by element: see "One entry, two rows" in the
        // header for the one entry that needs it and why filing it under a
        // single row would have been the registry lying about the tree.
        const rows = rowsOf(entry);
        assert.ok(rows.length > 0, `${key} is grid but names no row`);
        for (const row of rows) {
          assert.ok(ROWS.includes(row), `${key} is grid but names no row`);
        }
        assert.equal(
          new Set(rows).size,
          rows.length,
          `${key} names the same row twice, which is a typo wearing a two-row entry's clothes`,
        );
      } else {
        assert.equal(entry.row, undefined, `${key} is ${entry.class} and must take no row`);
      }
      if (entry.via !== undefined) {
        assert.ok(
          entry.class === "grid" || entry.class === "notice",
          `${key} is ${entry.class} and cannot delegate: only a row check or the notice door can be made elsewhere`,
        );
        assert.ok(
          SOURCE_BY_FILE.has(entry.via),
          `${key} delegates to ${entry.via}, which is not a source file`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The class, asserted from the source
// ---------------------------------------------------------------------------

describe("a class is a claim about the code, and the code is read", () => {
  /** file to the set of classes its entries carry. See the header on why. */
  const classesByFile = new Map();
  for (const [key, entry] of Object.entries(REGISTRY)) {
    const file = key.slice(0, key.lastIndexOf("#"));
    if (!classesByFile.has(file)) classesByFile.set(file, new Set());
    classesByFile.get(file).add(entry.class);
  }

  for (const [key, entry] of Object.entries(REGISTRY)) {
    if (entry.class !== "grid") continue;
    const file = key.slice(0, key.lastIndexOf("#"));
    const where = entry.via ?? file;
    test(`${key} consults the ${rowsOf(entry).join(" and ")} row in ${where}`, () => {
      assert.ok(
        referencesAny(where, GRID_MARKERS),
        `${where} references none of ${GRID_MARKERS.join(", ")}, so nothing there reads a row`,
      );
    });
  }

  for (const [file, classes] of classesByFile) {
    if (classes.size !== 1 || !classes.has("transactional")) continue;
    test(`${file} sends transactionally and consults nothing`, () => {
      assert.ok(
        !referencesAny(file, GRID_MARKERS),
        `${file} is registered transactional but reads a notification row`,
      );
      assert.ok(
        !referencesAny(file, NOTICE_MARKERS),
        `${file} is registered transactional but reaches the notice lane`,
      );
    });
  }

  for (const [key, entry] of Object.entries(REGISTRY)) {
    if (entry.class !== "notice") continue;
    const file = key.slice(0, key.lastIndexOf("#"));
    const where = entry.via ?? file;
    test(`${key} goes through the notice lane${entry.via ? ` in ${where}` : ""}`, () => {
      assert.ok(
        referencesAny(where, NOTICE_MARKERS),
        `${where} is registered notice but calls neither ${NOTICE_MARKERS.join(" nor ")}`,
      );
      if (entry.via !== undefined) {
        assert.ok(
          Object.entries(REGISTRY).some(
            ([other, its]) => other.startsWith(`${entry.via}#`) && its.class === "notice",
          ),
          `${key} delegates to ${entry.via}, which has no notice entry of its own`,
        );
      }
    });
  }

  for (const [file, classes] of classesByFile) {
    if (classes.size !== 1 || !classes.has("notice")) continue;
    test(`${file} is a notice lane and reads no row`, () => {
      // Per FILE, and only for a file that is nothing but notice: see the
      // header. A file carrying both lanes is registered twice and its grid
      // entry is what requires the marker this one forbids.
      assert.ok(
        !referencesAny(file, GRID_MARKERS),
        `${file} sends only notices and must consult no row, but it references ` +
          `one of ${GRID_MARKERS.join(", ")}`,
      );
    });
  }

  test("a two-row entry names exactly the rows its helper's type allows", () => {
    /*
     * The array form exists for ONE shape: a send parametrised on the row,
     * whose type says which rows it may be handed. Left to prose, an entry
     * could name any two rows and the guard would nod. So the declared rows are
     * read back out of the type, and each such entry must equal its type
     * exactly. Narrow the type and this fails until the registry agrees; widen
     * the registry and it fails until the type does. Two sends have the shape:
     *
     *  - `sendPushToRowAudience`'s own push, whose callers name the row:
     *    `PushBroadcastRow` in `src/lib/push/rowAudience.ts`, an `Extract`
     *    over the four;
     *  - a message by their settings in Messages, whose writer chooses the
     *    one row it reads: `GridRow` in `src/lib/audience/kind.ts`, the
     *    picker's own `Extract` over the categories.
     */
    const PARAMETRISED = [
      {
        key: "src/lib/push/rowAudience.ts#sendPushToUid",
        file: "src/lib/push/rowAudience.ts",
        type: /export type PushBroadcastRow = Extract<\s*PushNotificationKey,\s*([^>]+)>/,
      },
      {
        key: "src/app/api/messages/route.ts#sendEmail",
        file: "src/lib/audience/kind.ts",
        type: /export type GridRow = Extract<\s*NotificationCategory,\s*([^>]+)>/,
      },
    ];
    for (const { key, file, type } of PARAMETRISED) {
      const source = SOURCE_BY_FILE.get(file);
      assert.ok(source, `${file} is gone: the array-valued entry ${key} describes nothing`);
      const union = type.exec(source);
      assert.ok(union, `the row type in ${file} moved or changed shape: re-read that file`);
      const allowed = [...union[1].matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1]).sort();
      assert.ok(allowed.length >= 2, "a one-row helper does not need the array form");

      const entry = REGISTRY[key];
      assert.ok(entry, `${key} is not registered`);
      assert.deepEqual(
        rowsOf(entry).slice().sort(),
        allowed,
        "the rows this entry declares and the rows its helper's type permits have " +
          "drifted apart, so one of the two is describing a tree that does not exist",
      );
    }

    // Every OTHER grid entry names exactly one row: the array is for a send
    // that genuinely serves several, not a way to avoid choosing.
    for (const [key, other] of Object.entries(REGISTRY)) {
      if (other.class !== "grid" || PARAMETRISED.some((each) => each.key === key)) continue;
      assert.equal(
        rowsOf(other).length,
        1,
        `${key} names several rows. Only a row-parametrised helper may, and this ` +
          "is not one: say which row this send is.",
      );
    }
  });

  test("every marker resolves through the one table of defaults", () => {
    // A sixth way of asking a row is fine; a sixth way that compares a stored
    // value to `false` by hand is the drift the grid exists to end.
    for (const [marker, file] of Object.entries(MARKER_DEFINED_IN)) {
      assert.ok(existsSync(join(REPO_ROOT, file)), `${marker} is defined in ${file}, which is gone`);
      const others = REACHES_THE_TABLE.filter((needle) => needle !== marker);
      assert.ok(
        referencesAny(file, others),
        `${file} defines ${marker} but reaches none of ${others.join(", ")}`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The scanner, on itself
// ---------------------------------------------------------------------------

describe("the scanner would catch a new send", () => {
  const sitesOf = (source) =>
    [...callSitesIn("x.ts", source).keys()].map((k) => k.split("#")[1]).sort();
  const countsOf = (source) =>
    Object.fromEntries(
      [...callSitesIn("x.ts", source)].map(([k, n]) => [k.split("#")[1], n]),
    );

  test("a second call in one file is counted rather than folded away", () => {
    // The direction a Set could not see: two sends in one file looked exactly
    // like one, so a send added to a registered module shipped unclassified.
    assert.deepEqual(countsOf("await sendEmail(a);\nawait sendEmail(b);"), { sendEmail: 2 });
    assert.deepEqual(countsOf("await sendEmail(a);"), { sendEmail: 1 });
    assert.deepEqual(countsOf("await sendEmail(a);\nawait sendRsvpEmail(b);"), {
      sendEmail: 1,
      sendRsvpEmail: 1,
    });
  });

  test("a plain call, an awaited call and a voided call all register", () => {
    assert.deepEqual(sitesOf("sendEmail({ to });"), ["sendEmail"]);
    assert.deepEqual(sitesOf("await sendEmail({ to });"), ["sendEmail"]);
    assert.deepEqual(sitesOf("void sendEmail({ to });"), ["sendEmail"]);
    assert.deepEqual(sitesOf("  return sendRsvpEmail(args);"), ["sendRsvpEmail"]);
    assert.deepEqual(sitesOf("await mirrorTaskEmailToPush(uid, p);"), ["mirrorTaskEmailToPush"]);
  });

  test("the notice lane's two doors are scanned, and the tree really uses them", () => {
    // They were tracked before they existed so the notice-lane PR could add
    // registry rows rather than edit this scanner. They exist now, so the
    // assertion flips: a tree with no call of either door would mean the lane
    // had been dismantled without anybody noticing, and every notice entry
    // above would be describing code that no longer runs.
    assert.deepEqual(sitesOf("await sendNotice(args);"), ["sendNotice"]);
    assert.deepEqual(sitesOf("await sendNoticePush(uid, p);"), ["sendNoticePush"]);
    for (const door of ["#sendNotice", "#sendNoticePush"]) {
      assert.ok(
        [...FOUND.keys()].some((k) => k.endsWith(door)),
        `nothing in src calls ${door.slice(1)}: the notice lane has no callers`,
      );
    }
  });

  test("a definition, a comment and a property access are not call sites", () => {
    assert.deepEqual(sitesOf("export async function sendEmail({ to }) {}"), []);
    assert.deepEqual(sitesOf("function sendRsvpEmail(a) {}"), []);
    assert.deepEqual(sitesOf("// Called from `sendEmail()` after every response."), []);
    assert.deepEqual(sitesOf("/**\n * Called from sendEmail() once per address.\n */"), []);
    assert.deepEqual(sitesOf("await mailer.sendEmail(opts);"), []);
    assert.deepEqual(sitesOf("await logEmailSend(db, entry);"), []);
    assert.deepEqual(sitesOf("const notSendEmail = 1;"), []);
  });

  test("a marker in a comment does not count as consulting a row", () => {
    // The class assertions read stripped source for the same reason the
    // scanner does: a file that only MENTIONS `wantsCategory(` in a header
    // would otherwise pass as gated.
    const rel = "src/lib/firestore/notifications.ts";
    const saved = SOURCE_BY_FILE.get(rel);
    SOURCE_BY_FILE.set(rel, "// wantsCategory(prefs, row) is read elsewhere\nexport const x = 1;");
    try {
      assert.equal(referencesAny(rel, GRID_MARKERS), false);
    } finally {
      SOURCE_BY_FILE.set(rel, saved);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. The scanner's reach, derived from the tree
// ---------------------------------------------------------------------------

/**
 * The doors a wrapper is a wrapper AROUND. A file that reaches one of these is
 * a file that can send, so an exported sender in it is a symbol somebody else
 * calls to make a message happen.
 */
const SEND_PRIMITIVES = ["sendEmail(", "sendPushToUid(", "sendNotice(", "sendNoticePush("];

/**
 * Names in {@link TRACKED} that the tree does not define yet, each with the
 * reason it is listed anyway. Both halves of the derivation check consult
 * this, so a door that later gets built is not silently excused twice.
 */
const NOT_BUILT_YET = {
  // EMPTY, and that is the state to keep it in. `sendNotice` and
  // `sendNoticePush` lived here while the notice lane was a contract rather
  // than code; both are built, so both were removed, which is the removal the
  // assertion below insists on ("is built now: drop it from NOT_BUILT_YET").
  // The next door tracked ahead of itself goes here with its reason.
};

/** `export function send…` / `export const notify… =`, name only. */
const EXPORTED_SENDER =
  /export\s+(?:async\s+)?function\s+((?:send|notify|mirror)\w*)\s*\(|export\s+const\s+((?:send|notify|mirror)\w*)\s*[:=]/g;

/** Every exported sender the tree defines, to the file that defines it. */
function exportedSenders() {
  const found = new Map();
  for (const [rel, source] of SOURCE_BY_FILE) {
    const code = stripComments(source);
    if (!SEND_PRIMITIVES.some((primitive) => code.includes(primitive))) continue;
    EXPORTED_SENDER.lastIndex = 0;
    let match;
    while ((match = EXPORTED_SENDER.exec(code)) !== null) {
      const name = match[1] ?? match[2];
      if (!found.has(name)) found.set(name, rel);
    }
  }
  return found;
}

/** True when some OTHER file in `src` names this symbol, so it has callers. */
function usedOutside(name, definedIn) {
  const word = new RegExp(`\\b${name}\\b`);
  for (const [rel, source] of SOURCE_BY_FILE) {
    if (rel === definedIn) continue;
    if (word.test(stripComments(source))) return true;
  }
  return false;
}

describe("the scanner's reach is derived from the tree, not remembered", () => {
  const SENDERS = exportedSenders();

  test("the derivation found the wrappers it should", () => {
    // A derivation that silently matched nothing would excuse every name.
    assert.ok(SENDERS.size >= 10, `only ${SENDERS.size} exported senders derived`);
    for (const anchor of ["sendEmail", "sendRsvpEmail", "notifyWorksheetEvent"]) {
      assert.ok(SENDERS.has(anchor), `the derivation missed ${anchor}`);
    }
  });

  test("every exported sender with callers is tracked", () => {
    // The hole this closes: a new `sendEventAnnouncementEmail` in a new module
    // gets its OWN `sendEmail` call classified, and every route that calls the
    // wrapper escapes the registry, because the scanner never looks for a
    // symbol nobody added to TRACKED.
    const untracked = [];
    for (const [name, definedIn] of SENDERS) {
      if (TRACKED.includes(name)) continue;
      if (!usedOutside(name, definedIn)) continue;
      untracked.push(`  ${name} (${definedIn})`);
    }
    assert.deepEqual(
      untracked.sort(),
      [],
      "these exported senders are called from elsewhere in src and the scanner " +
        "does not look for them, so their call sites are unclassified. Add each " +
        "to TRACKED and register its call sites:\n" +
        untracked.join("\n"),
    );
  });

  test("every tracked name is one the tree defines, or says why not", () => {
    const orphans = TRACKED.filter(
      (name) => !SENDERS.has(name) && !(name in NOT_BUILT_YET),
    ).sort();
    assert.deepEqual(
      orphans,
      [],
      "these tracked symbols are defined nowhere in src. Delete them, or give " +
        "each a reason in NOT_BUILT_YET:\n" + orphans.map((name) => `  ${name}`).join("\n"),
    );
    for (const [name, reason] of Object.entries(NOT_BUILT_YET)) {
      assert.ok(TRACKED.includes(name), `${name} is excused but not tracked`);
      assert.ok(reason.length > 40, `${name}'s reason is too short to be one`);
      assert.ok(
        !SENDERS.has(name),
        `${name} is built now: drop it from NOT_BUILT_YET and register its call sites`,
      );
    }
  });
});
