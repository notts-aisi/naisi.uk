/**
 * WHO THE SERVER CONTACTS IS THE SERVER'S DECISION, NEVER A LIST THE CALLER
 * WROTE.
 *
 * WHY. A send route addresses only people on the task's roster. A list the
 * caller wrote (`comment.mentions`, the reviewer list on a subtask, the
 * reviewer list on a signoff row) is filtered against that roster by one
 * chokepoint, `src/lib/tasks/recipientScope.ts`, before it is used, and this
 * guard is what keeps every future send inside the same sentence:
 *
 *  1. THE CHOKEPOINT, executed: the roster is `completerUids ∪ reviewerUids`,
 *     and everything else is dropped silently rather than refused, so no
 *     refusal can be read back as a question about which uids exist.
 *  2. THE THREE ROUTES, executed as an approved member on a personal task it
 *     owns and on a shared one: an off-roster uid named in a comment, in a
 *     subtask's reviewer list, or in a signoff row's reviewer list receives
 *     nothing, while the people actually on the task still do. A `pending`
 *     account is refused a step earlier, by the approved-account floor in
 *     `src/lib/firebase/eligibility.ts`, and that is pinned here too so the
 *     two layers are proved together rather than one assumed.
 *  3. THE TREE: every uid array read in a file that can send is registered
 *     with where the array comes from and, when the caller writes it, the
 *     literal that scopes it. Both directions, per-file per-field counts, a
 *     written reason each. A new recipient list fails here until somebody
 *     writes down why the caller cannot choose who it reaches.
 *  4. THE PICKER ("Who is this for?", `src/lib/audience/`): the people a
 *     caller names one by one are admitted by its scope table, executed here
 *     as every role, and every file that can send and takes people from the
 *     picker resolves them through its one door, `resolveAudience`.
 *
 * `tests/task-email-routes.test.mjs` is the neighbour that asks a different
 * question of the same five routes: whether the three gates that decide
 * WHETHER to send still run. This one asks who the send may reach.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";
import { SEND_DOOR_CALL } from "./lib/sendDoors.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// The scanner
// ---------------------------------------------------------------------------

/**
 * The doors a message leaves through, shared with
 * `tests/notification-classification.test.mjs` (see `tests/lib/sendDoors.mjs`).
 */
const SEND_DOORS = SEND_DOOR_CALL;

/**
 * HELPERS THAT SEND ON ANOTHER FILE'S BEHALF, which are not doors: a file that
 * hands its recipients to one of these sends as surely as one calling a door,
 * so the scan reads it too. Each is exported from a file that itself sends,
 * checked below in both directions.
 */
const SENDS_THROUGH = new Map([
  [
    "sendAll",
    {
      file: "src/lib/courses/visit/save.ts",
      why: "a one-week visit's emails, each recipient through `sendVisitEmail`: called by the visit's own save and by a session called off with a visit to it",
    },
  ],
  [
    "sendVisitsOff",
    {
      file: "src/lib/courses/visit/hostOff.ts",
      why: "the emails of the visits that end with a session called off, through `sendAll`: called by Change a session and by a finished register's It didn't happen",
    },
  ],
]);

/** A file that sends: through a door, or through a helper that does. */
const SENDS = new RegExp(`${SEND_DOORS.source}|\\b(?:${[...SENDS_THROUGH.keys()].join("|")})\\s*\\(`);

/**
 * A name that reads as "somebody a message is going to". Not `audience`, which
 * in this tree is mostly the `"user" | "guest"` field on a subscription row and
 * costs a dozen entries that answer nothing.
 */
const RECIPIENT_NAME = "mentions|uids|recipients|[a-zA-Z]+Uids|[a-zA-Z]*Emails|[a-zA-Z]*Addresses";

/**
 * THE SHAPES THE SCAN READS: `const { mentions } = comment`,
 * `comment?.mentions`, `snap.data().mentions`, a recipient named singularly in
 * a request body, and a list a route builds for itself. Each of those is one
 * bind away from the shape the routes actually use.
 */
const MEMBER_READ = new RegExp(
  `(?:^|[^\\w.$])([A-Za-z_$][\\w$]*)\\s*\\??\\.\\s*(${RECIPIENT_NAME})\\b`,
  "g",
);
const CALL_RESULT_READ = new RegExp(`\\)\\s*\\??\\.\\s*(${RECIPIENT_NAME})\\b`, "g");
const DESTRUCTURED_READ = /(?:const|let)\s*\{([^}]*)\}\s*=\s*([A-Za-z_$][\w$]*)/g;
/** A recipient the REQUEST names, singularly. `body.uid`, `parsed.email`. */
const BODY_RECIPIENT = /\b(body|payload|parsed|json|raw|input)\s*\??\.\s*(uid|email)\b/g;
/** A list the file assembles for itself, which is where its recipients land. */
const LOCAL_LIST = /(?:const|let)\s+((?:[A-Za-z_$][\w$]*)?[Rr]ecipient[\w$]*)\s*(?::[^=]*)?=/g;

/**
 * Code only: comments gone, string bodies emptied. The string half matters
 * here, because the authority keys the eligibility chokepoint takes are
 * strings that read exactly like a field access (`"tasks.completerUids"`), so
 * a scanner that keeps strings registers a dozen gates that are not reads at
 * all and the registry stops meaning anything. `tests/lib/stripSource.mjs`
 * does it with a tokeniser rather than four regexes, for the reason written
 * out there.
 */
function codeOf(file) {
  return stripSource(readFileSync(file, "utf8"));
}

/**
 * Comment-free source WITH its strings, for checking a literal the registry
 * names. Every filter this registry points at is a call whose argument is a
 * string or a template (`rateLimit(\`resend:email:${email}\`)`), and the
 * scanner's own reading empties exactly those. Comments still go, so a gate
 * mentioned in prose does not count as a gate.
 */
function withStrings(file) {
  return stripSource(readFileSync(file, "utf8"), { keepStrings: true });
}

function* walkTs(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walkTs(full);
    else if (/\.tsx?$/.test(entry)) yield full;
  }
}

/** Every recipient source in a sending file, with how many times it is read. */
function scanRecipientSources(roots, assert) {
  const found = new Map();
  const bump = (key) => found.set(key, (found.get(key) ?? 0) + 1);
  for (const root of roots) {
    for (const file of walkTs(join(REPO_ROOT, root))) {
      const raw = readFileSync(file, "utf8");
      const source = codeOf(file);
      // A file that reads as nothing is a file this scan would silently skip,
      // so it fails here instead.
      assertReadable(raw, source, relative(REPO_ROOT, file), assert);
      if (!SENDS.test(source)) continue;
      const path = relative(REPO_ROOT, file).split("\\").join("/");
      let m;
      MEMBER_READ.lastIndex = 0;
      while ((m = MEMBER_READ.exec(source)) !== null) bump(`${path}#${m[1]}.${m[2]}`);
      CALL_RESULT_READ.lastIndex = 0;
      while ((m = CALL_RESULT_READ.exec(source)) !== null) bump(`${path}#().${m[1]}`);
      DESTRUCTURED_READ.lastIndex = 0;
      while ((m = DESTRUCTURED_READ.exec(source)) !== null) {
        for (const raw of m[1].split(",")) {
          const name = raw.trim().split(":")[0].trim();
          if (new RegExp(`^(?:${RECIPIENT_NAME})$`).test(name)) bump(`${path}#${m[2]}.${name}`);
        }
      }
      BODY_RECIPIENT.lastIndex = 0;
      while ((m = BODY_RECIPIENT.exec(source)) !== null) bump(`${path}#${m[1]}.${m[2]}`);
      LOCAL_LIST.lastIndex = 0;
      while ((m = LOCAL_LIST.exec(source)) !== null) bump(`${path}#local:${m[1]}`);
    }
  }
  return found;
}

/**
 * The markers that say a line is building a recipient set. A `gate` or a
 * `record` entry claims its field reaches none of them, and that claim is
 * checked against the source rather than believed.
 */
const RECIPIENT_MARKERS = [
  "recipientSet",
  "recipientList",
  "recipientUids",
  "resolveUsers(",
  "resolveTaskUsers(",
  "sendEmail(",
  "mirrorTaskEmailToPush(",
  "notifyWorksheetEvent(",
];

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

/**
 * Where each uid array comes from, one entry per `file#object.field`.
 *
 *  - `gate`      the read decides whether the CALLER may act. It is the
 *                authority-at-use question, and `tests/authority-at-use.test.mjs`
 *                owns it; all this file asks is that the array does not also
 *                become a recipient list. Proved by `isNamedWithStanding(` in
 *                the file and by the field reaching no recipient marker.
 *  - `roster`    a uid array on the resource itself, written somewhere the
 *                caller's own claim is not the input. `writtenBy` names that
 *                place, and a `.ts` path there must exist.
 *  - `caller`    the caller wrote it: a request body, or a document field in a
 *                band `firestore.rules` lets them write. `filteredBy` names
 *                the literal that scopes it, and that literal must be in the
 *                file. This is the class the guard exists for.
 *  - `derived`   the output of a filter applied here, or an argument handed
 *                over by a registered caller. `derivedFrom` lists the entry
 *                keys it comes from, each of which must exist.
 *  - `record`    a caller-written array that records who ACTED. It reaches no
 *                recipient set and gates nothing about the caller, and both
 *                halves of that are checked against the source.
 */
const RECIPIENT_SOURCES = new Map([
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add/route.ts#body.uid",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "if (!(await db.collection(\"users\").doc(uid).get()).exists)",
      why:
        "The one person Add somebody gives a place to, named by an admin or the intake's lead (asked before the body is read): " +
        "an account that exists, and every rule of addByHand after it. The email goes to that account's own address and nobody else.",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "typeof email !== \"boolean\"",
      why: "Whether to email the person given the place: a yes or a no, which names nobody.",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/join-link/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "typeof typed !== \"string\"",
      why:
        "The one address the link to join first goes to, typed by an admin or the intake's lead (asked before the body is " +
        "read): its shape checked, and at most one link to it for one course a London day, read from the email log.",
    },
  ],
  // The AI at Nottingham survey's alert that its hourly ceiling on codes was
  // reached: to the accounts on the survey's own list, and to nobody a
  // request names.
  [
    "src/lib/aiSurvey/adminAlert.ts#state.adminUids",
    {
      reads: 2,
      origin: "record",
      why:
        "The accounts that run the survey, kept on its own record and changed only by hand in the datastore. " +
        "No route writes that list and nothing in a request reaches it, so a stranger asking for a code " +
        "cannot choose who the alert goes to.",
    },
  ],
  // A week review's follow-up (privacy v15): the request names the PERSON to
  // have a word with, and the people it reaches are their group's live
  // facilitators, read on the server.
  [
    "src/lib/courses/weekReview/followUp.ts#input.uid",
    {
      reads: 7,
      origin: "caller",
      filteredBy: "if (!fellowsOf(door).has(input.uid))",
      why:
        "The person to have a word with, named by uid. Refused unless they hold a place on the " +
        "programme and do not facilitate on its run, and never a recipient: the message goes to " +
        "their group's facilitators.",
    },
  ],
  [
    "src/lib/courses/weekReview/followUp.ts#local:recipient",
    {
      reads: 1,
      origin: "assembled",
      why: "One facilitator's resolved account, looked up from the task's completers, which the server chose.",
    },
  ],
  // A one-week visit, arranged or called off: the address names the PERSON
  // (staff's press), or the person is the session's own (their cancel); the
  // people emailed are that person (only when staff pressed) and the two
  // groups' facilitators, read on the server inside the transaction.
  [
    "src/lib/courses/excused/decide.ts#input.uid",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "request.aboutVisit &&",
      why:
        "The person whose visit ended, handed in by the visit's own save or by a session called off: only their own requests " +
        "on the run are read (`standingRequestsIn`), and only one asked about that visit's session and still waiting is " +
        "withdrawn. Nobody is emailed from it: a visit that ends takes its waiting request with it quietly.",
    },
  ],
  // Calling a session off, by Change a session or by a finished register's own It
  // didn't happen, ends a visit to it and sends the visit's emails through
  // `sendVisitsOff` (`src/lib/courses/visit/hostOff.ts`): read as sending files.
  [
    "src/app/api/courses/groups/[groupId]/session/change/route.ts#audience.recipients",
    {
      reads: 4,
      origin: "assembled",
      sourceOutsideScan:
        "Built by updateEmailAudience (src/lib/courses/updates/audience.ts) for the one group with `withFacilitators` and the " +
        "week of the session: the people whose session that week is the group's, from the run's own active, told enrolment " +
        "rows through the shared cohort-audience helper, but the visitors whose visit ends with the session (`except`), and " +
        "the group's facilitatorUids (written by src/lib/courses/groupFacilitators.ts) each held to their bar, never the " +
        "presser. Nothing in the request names a recipient.",
      why:
        "The optional notice of a change to one session: who it reaches, counted by the same function the preview's number " +
        "comes from; the request carries only that number, checked before anything changes.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/change/route.ts#found.facilitatorUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "Whether the presser facilitates the group, held to the bar they were appointed behind: who may change a session. " +
        "It names no recipient.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/change/route.ts#press.visitEmails",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "visitEmailsNow !== press.visitEmails",
      why:
        "The number of visit emails the preview showed, sent back with the press. Only compared with the number worked out " +
        "again inside the transaction (a different one refuses, nothing written); it names nobody.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/change/route.ts#visit.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/lib/courses/visit/hostOff.ts#local:recipients"],
      why: "The emails of each visit that ends with the session, counted to compare with the number the press was shown.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#().uids",
    {
      reads: 5,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/attendance/route.ts",
      why:
        "The people marked on the session's register, written by the group's facilitators through the register's own route, " +
        "never by the request: named in the preview, cleared from the register and taken off the figures. Nobody is emailed " +
        "from them.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#linesCalledOff.uids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/attendance/route.ts",
      why:
        "The people marked on the session's register, written by the group's facilitators through the register's own route, " +
        "never by the request: named in the preview, cleared from the register and taken off the figures. Nobody is emailed " +
        "from them.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#linesSetForSession.uids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/attendance/route.ts",
      why:
        "The people marked on the session's register, written by the group's facilitators through the register's own route, " +
        "never by the request: named in the preview, cleared from the register and taken off the figures. Nobody is emailed " +
        "from them.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#emailTo.uids",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "Built by chaseFacts (src/lib/courses/registerCorrection/chase.ts): the people the unfinished register's reminder " +
        "would go to again, the group's facilitators held to their bar, read on the server. Only their names reach the " +
        "preview; nothing is sent from it here.",
      why: "Who a correction's preview says the register's reminder goes to again, named for the reader.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#audience.recipients",
    {
      reads: 4,
      origin: "assembled",
      sourceOutsideScan:
        "Built by updateEmailAudience (src/lib/courses/updates/audience.ts) for the one group with `withFacilitators` and the " +
        "week of the session: the people whose session that week is the group's, from the run's own active, told enrolment " +
        "rows through the shared cohort-audience helper, but the visitors whose visit ends with the session (`except`), and " +
        "the group's facilitatorUids (written by src/lib/courses/groupFacilitators.ts) each held to their bar, never the " +
        "presser. Nothing in the request names a recipient.",
      why:
        "It didn't happen's optional notice: who it reaches, counted by the same function the preview's number comes from; " +
        "the request carries only that number, checked before anything changes, and the sheet posts the notice itself.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#body.visitEmails",
    {
      reads: 6,
      origin: "caller",
      filteredBy: "body.visitEmails < 0",
      why:
        "The number of visit emails the preview showed, sent back with the press: a whole number or the press is refused. " +
        "It names nobody.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#press.visitEmails",
    {
      reads: 2,
      origin: "caller",
      filteredBy: "visitEmailsNow !== press.visitEmails",
      why:
        "The same number, handed to the session's own check and compared with the number worked out again inside the " +
        "transaction (a different one refuses, nothing written). It names nobody.",
    },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts#visit.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/lib/courses/visit/hostOff.ts#local:recipients"],
      why: "The emails of each visit that ends with the session, counted to compare with the number the press was shown.",
    },
  ],
  // Taking somebody off the run: the hosts of their visits still to come are told.
  [
    "src/lib/courses/visit/removed.ts#host.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The facilitators named on the host group's own document, read to address their accounts in one read; who is " +
        "emailed is `visitRecipients`' answer from those accounts (standing behind the role, an address, never the person " +
        "removed or the presser). The host is the group a visit already on the person's place names.",
    },
  ],
  [
    "src/lib/courses/visit/removed.ts#each.recipients",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "Built by visitRecipients (src/lib/courses/visit/plan.ts) from the facilitators named on the host group's document, " +
        "each held to the standing the role is appointed behind, with an address, never the person removed and never the " +
        "presser. The host is the group of a visit already on the place; nothing in the request names anybody.",
      why: "Who a removal emails about a visit it ends: the host's facilitators, counted for the press and sent one by one by `sendAll`.",
    },
  ],
  [
    "src/lib/courses/takeOff/send.ts#plan.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `planTakeOff` (src/lib/courses/takeOff/plan.ts) inside the removal's transaction from the person's own " +
        "account and, only when Publish had told them their group, the facilitators named on that group's document " +
        "(`visitRecipients`: standing behind the role, an address, never the person twice and never the presser). " +
        "Nothing in the request names anybody but the person in the address.",
      why: "The people taking somebody off a run emails beside the visits it ends: the person, then their group's facilitators.",
    },
  ],
  [
    "src/lib/courses/visit/hostOff.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by visitRecipients (src/lib/courses/visit/plan.ts) from the account of the person whose visit ends and the " +
        "facilitators named on their own group's document, each held to the standing the role is appointed behind, with " +
        "an address, never the presser. The person is a told learner whose visit to that session the run's own places " +
        "record; nothing in a request names anybody.",
      why: "Who a visit that ends with its session emails: the person, and their own group's facilitators.",
    },
  ],
  [
    "src/lib/courses/visit/hostOff.ts#each.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/lib/courses/visit/hostOff.ts#local:recipients"],
      why: "The same people, counted for the preview's staff-facing sentence.",
    },
  ],
  [
    "src/lib/courses/visit/hostOff.ts#visit.recipients",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: ["src/lib/courses/visit/hostOff.ts#local:recipients"],
      why: "The same people: the number on the History row, and the list `sendAll` emails one by one after the commit.",
    },
  ],
  [
    "src/lib/courses/visit/save.ts#input.uid",
    {
      // Four more since the limit on these emails: each save reads the facts
      // once before its transaction (so a refused press reads no counter) and
      // reads and claims the limit by the person's uid inside it
      // (`visitLimitsIn`), arranging and calling off.
      // Two more: arranging and calling off each hand it to the quiet withdrawal of a
      // request still waiting about the visit's session (`withdrawVisitRequestsIn`).
      // One more: approving a request ticked "I'd join online" names the person's
      // own line of the host's register for their word (`joiningOnlineAtHost`),
      // which emails nobody: the host's facilitators are the visit's own recipients.
      // One fewer: calling a visit off now asks the one rule that takes the word
      // away (`onlineWordGone`) once, where it read the uid twice.
      reads: 16,
      origin: "caller",
      filteredBy: "if (!read.ok) throw new Stop(read);",
      why:
        "The person whose visit it is, named by uid in staff's address or the session's own uid on the person's cancel. " +
        "Refused unless they hold an active learner's place in a group of the run that Publish has told (`readVisitFacts`), " +
        "and emailed only at the address on their own account; every other recipient is a facilitator of one of the two " +
        "groups, read on the server. The extra reads are the same facts read before the save, and the key of the stored " +
        "count of presses about that person, which emails nobody.",
    },
  ],
  [
    "src/lib/courses/visit/save.ts#plan.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `visitRecipients` (`src/lib/courses/visit/plan.ts`) inside the transaction from the person's own " +
        "account (only when staff pressed) and the facilitators named on the host's and their own group's documents, " +
        "each held to the standing the role is appointed behind, with an address, never the person among them and " +
        "never the presser.",
      why: "The people one visit's arranging or calling off emails: the person, the host's facilitators and their own group's.",
    },
  ],
  // A move to another group for good, made mid-term: the address names the
  // PERSON moved, and the people the move emails are that person and the two
  // groups' facilitators, read on the server inside the move's transaction.
  [
    "src/lib/courses/staffMove/save.ts#input.uid",
    {
      // CHANGED ON PURPOSE (December 2026): a sixth read, the person's own open ask for a different group, read in the
      // move's transaction and closed in its write (`openAskBeforeStaffMove`); it sends nothing to anybody.
      reads: 6,
      origin: "caller",
      filteredBy: "if (!read.ok) return read;",
      why:
        "The person to move, named by uid in the address. Refused unless they hold an active learner's place " +
        "in a group of the run that Publish has told (`readMoveFacts`), and emailed only at the address on " +
        "their own account; every other recipient is a facilitator of one of the two groups, read on the server. " +
        "Their own open ask for a different group is read by the same uid, to close it, and emails nobody.",
    },
  ],
  [
    "src/lib/courses/staffMove/save.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `moveRecipients` (`src/lib/courses/staffMove/plan.ts`) inside the move's transaction from " +
        "the person's own account and the facilitators named on the two groups' documents, each held to the " +
        "standing the role is appointed behind, with an address, never the person twice and never the presser.",
      why: "The people one move emails: the person, the new group's facilitators and the old group's.",
    },
  ],
  // A move that settles somebody's ask for a different group, from week 2 on: the group joined is told, in a
  // People-tab move's own words, by the same recipients rule as "new".
  [
    "src/lib/applications/intakes/decide/groupAsks.ts#joinedGroupEmail.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `joinedGroupEmail` (`src/lib/courses/staffMove/plan.ts`) through `moveRecipients`, kept to its " +
        "\"new\" recipients: the facilitators named on the group the person moved to, each held to the standing the " +
        "role is appointed behind, with an address, never the person moved and never the presser.",
      why: "The group joined by a move that settled an ask from week 2 on: its facilitators alone, never the group left.",
    },
  ],
  // An explainer, scheduled from a week's review: the one email goes to
  // whoever explains, the account the admin chose, which the server reads and
  // holds to the committee or an admin before anything is written or sent.
  [
    "src/lib/courses/explainers/schedule.ts#local:recipient",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The one account the admin chose as whoever explains (`ask.explainerUid`, read from the request by " +
        "`readScheduleAsk`), a field the scan cannot name. The server reads that account and refuses anybody not on " +
        "the committee or an admin (`MAY_EXPLAIN`) before anything is written or sent, and the request names nobody " +
        "else: nobody in the groups is a recipient.",
      why:
        "Whoever explains, resolved from the one account the admin chose, after the server held it to the committee " +
        "or an admin. Nobody in the groups is a recipient: their tickets say it.",
    },
  ],
  [
    "src/lib/courses/weekReview/followUp.ts#task.completerUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/lib/courses/weekReview/followUpTask.ts",
      why:
        "The task's completers: the person's group's live facilitators with a standing account, " +
        "read off the group on the server. The request names nobody it reaches.",
    },
  ],
  [
    "src/app/api/admin/application-emails/send/route.ts#body.uid",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "if (!isAdmin && !isSelfSubmitted)",
      why:
        "The MEMBER whose lifecycle email is being sent, named by uid. Only an admin may name " +
        "somebody else; the one other caller is a pending account naming itself. The " +
        "addresses come off that member's own user document, never off the body.",
    },
  ],
  [
    "src/app/api/admin/application-emails/send/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The deliverable addresses of the one member the gate above admitted, resolved from " +
        "that member's own user document rather than from the request.",
      why:
        "The deliverable addresses of the one member the gate above admitted, resolved from " +
        "their user document.",
    },
  ],
  [
    "src/app/api/admin/application-emails/send/route.ts#template.recipients",
    {
      reads: 1,
      origin: "record",
      why:
        "Which of that member's own addresses the admin-edited template writes to, personal " +
        "or university. It chooses between addresses already on the user document, and names " +
        "nobody.",
    },
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Worked out inside the send's transaction from the intake's own applications (`readPeople`), each read by the ids its document is keyed by. The request names a record, a group and some words, and never a person.",
      why:
        "The people the press will email: the group as it stands at that moment, minus anybody already sent this record's email, never the sender and never an account that has gone.",
    },
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts#plan.recipients",
    {
      reads: 3,
      origin: "assembled",
      sourceOutsideScan:
        "Worked out inside the send's transaction from the intake's own applications (`readPeople`), each read by the ids its document is keyed by. The request names a record, a group and some words, and never a person.",
      why:
        "The same people, handed from the transaction that planned the send to the loop that emails them, counted for the receipt and, when the press runs out of time, for how many are left.",
    },
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts#data.recipientUids",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "Worked out inside the send's transaction from the intake's own applications (`readPeople`), each read by the ids its document is keyed by. The request names a record, a group and some words, and never a person.",
      why:
        "The record's own list of who a press set out to reach, read back inside a person's claim only to ask that this person is still on it, so an account deleted since the plan was made is neither emailed nor written back (read twice in one line: that it is a list, and whether the person is in it).",
    },
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts#record.recipientUids",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Worked out inside the send's transaction from the intake's own applications (`readPeople`), each read by the ids its document is keyed by. The request names a record, a group and some words, and never a person.",
      why:
        "Who this record's earlier presses set out to reach, kept on the record by account id and read back only to find the ones a retry should reach: it is intersected with the group as it stands now.",
    },
  ],
  [
    "src/app/api/admissions/rounds/[roundId]/decide/route.ts#local:recipient",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The uid comes off the `admissionApplications` row named in the request, which the " +
        "decide gate has already checked belongs to this round. Nothing in that path carries " +
        "a recipient-shaped name for the scan to find, and there is no list: it is one person.",
      why:
        "The one applicant whose appointment is being decided, read from the application row " +
        "the decision is about.",
    },
  ],
  [
    "src/lib/courses/nextWeekEmail.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `resolveNoticeAudience` from the group's own active `courseEnrolments` rows, " +
        "each person's address from their cohort row or their account, and each uid comes off a " +
        "document rather than a recipient-shaped field, so there is nothing for the scan to name " +
        "as its source.",
      why:
        "Everybody holding a place in one group, for \"Week N is open\": the push lane and the " +
        "schedule both send through here, and neither takes a recipient from a request.",
    },
  ],
  [
    "src/lib/courses/nextWeekEmail.ts#out.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Filled by `planRecipients` from the members `resolveNoticeAudience` answered for the group's week, " +
        "one by one, so each uid comes off a place document rather than a recipient-shaped field: there is " +
        "nothing for the scan to name as its source.",
      why:
        "Of the group's people for \"Week N is open\", the ones this send reaches: everybody but whoever had " +
        "the week's email from another group's send while on a one-week visit, or works in a copy of the week " +
        "not open yet. It only ever removes people from the audience; nobody comes from a request.",
    },
  ],
  [
    "src/lib/courses/nextWeekEmail.ts#plan.recipients",
    {
      // Twice: whether anybody is left to send to, before the claim; and the send's own list.
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "The answer of `planRecipients` (above), carried from the decision to the send and the register's preview.",
      why:
        "The same people as `out.recipients`: the preview counts them, and the send emails exactly them, so the " +
        "count on the register's button is the count that goes.",
    },
  ],
  [
    "src/lib/scheduler/jobs/nextWeekEmail.ts#people.completerUids",
    {
      reads: 1,
      origin: "record",
      why:
        "Who the card saying a group's \"Week N is open\" is held goes on the board of: the " +
        "programme's lead and the admins. The card is born notified and emails nobody; the " +
        "email it is about goes to the group, through the shared send.",
    },
  ],
  [
    "src/lib/scheduler/jobs/nextWeekEmail.ts#state.adminUids",
    {
      reads: 6,
      origin: "record",
      why:
        "The admins, read once a tick and kept (six reads of the one cached list) to put the " +
        "held card on their boards and to know the card as the job's own before archiving it. " +
        "Nobody is emailed from it.",
    },
  ],
  [
    "src/lib/applications/handover/teamsTell.ts#team.memberUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/lib/applications/handover/teamsAct.ts",
      why:
        "Whether the person whose team email just went is still in that team when what they were " +
        "told is recorded on it. It sends nothing. A team's people are written by the teams route, " +
        "which puts in only people taking part in the team's own group.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/regular/route.ts#audience.recipients",
    {
      reads: 5,
      origin: "assembled",
      sourceOutsideScan:
        "Built by groupNoticeAudience (src/lib/courses/groupChange/notice.ts), which is updateEmailAudience " +
        "(src/lib/courses/updates/audience.ts) for the one group with `withFacilitators`: the group's own active, " +
        "told enrolment rows through the shared cohort-audience helper, and the group's facilitatorUids (written " +
        "by src/lib/courses/groupFacilitators.ts) each held to their bar, never the presser. Nothing in the " +
        "request names a recipient.",
      why:
        "A new regular time's notice: who it reaches, counted by the same function the preview's number comes from; the request " +
        "carries only that number.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/regular/route.ts#local:recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/courses/groups/[groupId]/session/regular/route.ts#audience.recipients"],
      why: "The same audience, kept for the notice once every refusal has passed and the change is written.",
    },
  ],
  // A group's rooms for the rest of term, emailed by hand from the term's
  // rooms: everybody it reaches is read on the server, and the request
  // carries only the count it was shown and the press's key.
  [
    "src/lib/courses/termRoomsEmail/send.ts#facilitators.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "updateEmailAudience (src/lib/courses/updates/audience.ts) to the facilitators of the one group: its " +
        "facilitatorUids (written by src/lib/courses/groupFacilitators.ts) each held to their bar, at their own " +
        "address, never the presser, the do-not-email list applied. Nothing in the request names a recipient.",
      why: "The group's facilitators, who get every line of the group's rooms email.",
    },
  ],
  [
    "src/lib/courses/termRoomsEmail/send.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by planTermRoomsEmail from resolveNoticeAudience (src/lib/email/courseFacilitatorEmails.ts) for the " +
        "one group with `belongingInWeeks`: the run's own active, told learner rows whose place belongs to the group " +
        "in a week of a session still to come, never somebody only visiting it, each with the lines of their own " +
        "weeks, never the presser; then the group's facilitators above, each once by account and by address.",
      why: "Who one group's rooms email reaches, worked out again at the press and held to the count the button showed.",
    },
  ],
  [
    "src/lib/courses/termRoomsEmail/send.ts#plan.recipients",
    {
      reads: 9,
      origin: "derived",
      derivedFrom: ["src/lib/courses/termRoomsEmail/send.ts#local:recipients"],
      why: "The same people, counted for the preview and the press, sampled for the preview and sent one message each.",
    },
  ],
  [
    "src/lib/courses/sessionChange/roomNotice.ts#input.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Handed over by src/lib/courses/sessionChange/roomWrite.ts as it counted them: updateEmailAudience " +
        "(src/lib/courses/updates/audience.ts) for the one group with `withFacilitators` and the week of the session, " +
        "the people whose group that week is the group, from the run's own active, told enrolment rows through the " +
        "shared cohort-audience helper, and the group's facilitatorUids (written by src/lib/courses/groupFacilitators.ts) " +
        "each held to their bar, never the presser. Nothing in the request names a recipient.",
      why:
        "A room-only change's notice: who it reaches, counted by the same function the preview's number comes from and " +
        "checked against the button before the room is written; each gets one email at their own address.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#audience.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by updateEmailAudience (src/lib/courses/updates/audience.ts) for the one group, without its " +
        "facilitators: the group's own active, told enrolment rows through the shared cohort-audience helper, " +
        "never the presser. The person given the session is then taken out. Nothing in the request names a recipient.",
      why:
        "The optional notice that somebody else is running a session: who it reaches, counted by the same function " +
        "the preview's number comes from; the request carries only that number, checked again before anything changes.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#local:recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#audience.recipients"],
      why: "The same audience, without the person given the session, kept for the notice once every refusal has passed and the grant is written.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/remind/route.ts#found.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The gate: whether the presser facilitates the group, held to the bar they were appointed behind. It names no " +
        "recipient: who Remind reaches is the group's notice audience, worked out on the server (readRemindAudience), " +
        "and the group's facilitators are taken OUT of it, never put in.",
    },
  ],
  [
    "src/lib/applications/intakes/whenFree/ask.ts#input.uid",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "One person of the audience the ask route assembled on the server (readAskAudience in the same file): the people " +
        "the placing reader (readPlacingWeeks, an admin's or the intake's lead's) says hold a place and have not confirmed " +
        "their week and campuses, less anybody Publish has told their group, anybody with no address and anybody at a cap. " +
        "The request names nobody, only how many the button said.",
      why: "Whose record a press claims before their email goes (the id of the record, and the uid written on it), so two presses at once email nobody twice and the caps hold.",
    },
  ],
  [
    "src/lib/applications/intakes/placing/elsewhere.ts#input.uid",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "The one person the ask about another campus is for: the uid the request names, kept only when the placing " +
        "reader (readPlacingWeeks, an admin's or the intake's lead's) says they hold a place, sit in no group, and no " +
        "group is possible at their campus (noGroupPossible, in askElsewhere in the same file); anybody else is refused " +
        "before anything is claimed or sent.",
      why: "Whose record a press claims before their email goes (the id of the record, and the uid written on it), so two presses at once email them once and the caps hold.",
    },
  ],
  [
    "src/lib/courses/groupWeekWork/remind.ts#input.uid",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "One person of the audience the Remind route assembled on the server (readRemindAudience in " +
        "src/lib/courses/groupWeekWork/load.ts): the group's told places through resolveNoticeAudience, less anybody " +
        "who facilitates a live group of the run, the presser, anybody done, joined late or with no group. The request names at most one uid, " +
        "and only to narrow that audience to them; it never adds anybody.",
      why: "Whose record a press claims before their email goes, so a retry of the same press emails nobody again.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts#group.facilitatorUids",
    {
      reads: 3,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Whether one of the group's facilitators has started the register (then it needs no covering), and whether the " +
        "person a session would be given to facilitates the group. It names no recipient: the one email goes to the " +
        "person the press names, held to an approved account.",
    },
  ],
  [
    "src/lib/courses/excused/alert.ts#data.requestEmails",
    {
      reads: 1,
      origin: "record",
      why:
        "Whether an admin has switched off the email that a request to be excused has arrived, on their own user " +
        "document (`requestEmails.excused`, written by `src/app/api/courses/requests/emails/route.ts` for the caller " +
        "alone), or, for a message to the team, whether an admin switched it on or a standing lead the caller handed " +
        "in switched it off (`requestEmails.team`; a lead's untouched switch reads as on). It only ever leaves somebody " +
        "out: the audience is the accounts whose role is admin and the leads the caller read, never the person asking.",
    },
  ],
  [
    "src/lib/courses/excused/alert.ts#input.leadUids",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Handed in by one caller, the send of a message to the team (`src/lib/courses/teamAsk/ask.ts`), which builds it " +
        "on the server from `readRunLeads(db, aboutRunId)`: the accounts the forms name as the course's lead and co-leads, " +
        "each held to the lead's bar. No body names anybody in it, and a message with no course, or an access ask, hands none.",
      why:
        "Every standing lead of the course a card's message is about, sent the admins' own email under their own switch: " +
        "never the person asking, never somebody the admins' loop already read, never a uid that cannot be an id, " +
        "never a lead the Requests page turns away (`opensTheRequestsPage`).",
    },
  ],
  [
    "src/lib/scheduler/jobs/weekReminders.ts#group.facilitatorUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Who the reminder before a session says the session is with: the first names of the group's facilitators " +
        "who still stand behind the role, as words in the email. It names no recipient: the reminders go to the " +
        "group's notice audience for the session's week, and no facilitator is emailed.",
    },
  ],
  [
    "src/lib/scheduler/jobs/weekReminders.ts#each.facilitatorUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Whether the person being reminded facilitates a group of the run, held to the role's standing, which " +
        "leaves the certificate sentence out of their email as their programme page leaves it out. It names no " +
        "recipient.",
    },
  ],
  [
    "src/lib/scheduler/jobs/weekReminders.ts#own.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Whether somebody visiting the reminder's group for one week facilitates the group their place is in, held " +
        "to the role's standing by the visit card's own rule (`cardAsksFor`, which reads the list itself): their " +
        "visit's card then offers no Can't make it, so their email leaves that sentence out. It names no recipient.",
    },
  ],
  [
    "src/lib/courses/fourChoices/missedWeekTell.ts#group.facilitatorUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The group's facilitators told that somebody will miss their session on an intake's course (never a reason): " +
        "the group's own document as the press read it in its transaction, each named on it, held to the standing the " +
        "role is appointed behind, with an address, never the person who said it. The press names nobody: it names " +
        "only a session of the caller's own group, and only once for a person and a session.",
    },
  ],
  [
    "src/lib/courses/excused/decide.ts#group.facilitatorUids",
    {
      reads: 3,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The group's facilitators an approved request to be excused tells (never the reason): each named on the " +
        "group, held to the standing the role is appointed behind, with an address, never the person the request " +
        "is about and never the admin pressing. The press names nobody: the request names its group. The same " +
        "function (`facilitatorsToTell`) gives the facilitators Joining online tells " +
        "(`src/lib/courses/joiningOnline/tell.ts`), never the person who said it: the press names nobody there " +
        "either, only a session of the caller's own group.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/push/route.ts#group.facilitatorUids",
    {
      // One more: Finish's check of the lines still to set, made before the press is spent, asks who
      // Finish would record as there from the same facilitators, as the transaction asks it.
      reads: 4,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Which of the group's facilitators Finish may record as there or not there, and, on a register of an " +
        "intake's course, which of them running the session hold a place and count as here. It names no " +
        "recipient: next week's email goes to the group's told people through the shared send.",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts#audience.recipients",
    {
      reads: 5,
      origin: "assembled",
      sourceOutsideScan:
        "Built by groupNoticeAudience (src/lib/courses/groupChange/notice.ts), which is updateEmailAudience " +
        "(src/lib/courses/updates/audience.ts) for the one group with `withFacilitators`: the group's own active, " +
        "told enrolment rows through the shared cohort-audience helper, and the group's facilitatorUids (written " +
        "by src/lib/courses/groupFacilitators.ts) each held to their bar, never the presser. Nothing in the " +
        "request names a recipient.",
      why:
        "A room's notice: who it reaches, counted by the same function the preview's number comes from; the request " +
        "carries only that number.",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts#local:recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts#audience.recipients"],
      why: "The same audience, kept for the notice once every refusal has passed and the change is written.",
    },
  ],
  [
    "src/lib/courses/groupChange/notice.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/lib/courses/groupFacilitators.ts",
      why:
        "Which of a change's recipients are the group's facilitators, so they are not asked \"Can you make " +
        "this time?\". It adds nobody: the recipients are the audience `updateEmailAudience` works out on the " +
        "server, the group's told people and its facilitators with standing, never the presser.",
    },
  ],
  [
    "src/lib/courses/facilitatorAsks/act.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/lib/courses/groupFacilitators.ts",
      why:
        "Whether the person to be asked already facilitates one of the run's groups, which means " +
        "they are not asked again. It decides nothing about who an email goes to: an ask and a " +
        "reminder email only the one person the request names, at their own account's address.",
    },
  ],
  [
    "src/lib/applications/handover/teamsTell.ts#member.teammateUids",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/lib/applications/handover/teamsTell.ts#team.memberUids"],
      why:
        "The other people in a person's team, named in their email: the team's stored people who " +
        "still take part (`membersAsTold`). Names only; each email goes to its own person's address.",
    },
  ],
  [
    "src/lib/scheduler/jobs/registerReminders.ts#targets.uids",
    {
      reads: 1,
      origin: "record",
      why:
        "Who a covered register's reminder goes to instead of its facilitators (`chaseTargets`): the person who took it " +
        "in their place, or who gave it to somebody, read off the register's own `cover` (written only by the cover " +
        "route and the register's marking route), or the facilitator who last saved it. Each is held to an approved " +
        "account, an address, their own switch and the do-not-email list before the email goes.",
    },
  ],
  [
    "src/lib/scheduler/jobs/registerReminders.ts#().trackLeadUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "Whether the person a covered register's reminder goes to is one of the run's track leads, held to their bar, " +
        "which decides only which register page the email links them to (the run's own, which admits a track lead). " +
        "It adds nobody to who is emailed.",
    },
  ],
  [
    "src/lib/scheduler/jobs/registerReminders.ts#group.facilitatorUids",
    {
      reads: 5,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The facilitators of the group whose register is unfinished, each reminded once, " +
        "each held to the standing the role is appointed behind before the email goes; and, " +
        "for the chase once a register is covered or last saved by one of them (`chasedUids`, " +
        "`resolveChased`), whether the last to save it is one of them and which door holds a " +
        "person to their bar. The lead's Remind asks the same two functions.",
    },
  ],
  [
    "src/lib/courses/feedback/send.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "Who still takes part as a facilitator of a live group of the run, so feedback on a " +
        "facilitator's own work stays owed while they do. It names no recipient: each \"you have " +
        "feedback\" email goes to the person a stored piece is about, at their own account's address, " +
        "and only for pieces the admin left ticked that the server reads back and claims itself.",
    },
  ],
  // Remind on a programme's Check-ins view, an admin's press: a group's live
  // facilitators, read on the server from the group the body names.
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind/route.ts#plan.recipients",
    {
      reads: 4,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The facilitators of one of the programme's groups that still meet (`facilitatorRecipients`: the group's " +
        "facilitatorUids through `facilitatorsOf`, each held to the standing the role is appointed behind, with an " +
        "address and not on the do-not-email list). The body names a group and a session, never a person, and the " +
        "group must be one of the run's; the count must be the one the button showed.",
    },
  ],
  [
    "src/lib/surveys/checkIns/facilitatorReminder.ts#input.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind/route.ts#plan.recipients"],
      why: "The route's own list of the group's live facilitators, handed over as it was counted; each gets one email at their own address.",
    },
  ],
  [
    "src/lib/surveys/checkIns/open.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/courses/groups/[groupId]/facilitators/route.ts",
      why:
        "The group's facilitators, whom the check-in never reaches: taken out of the people its register " +
        "marks there (`hereOf`) before any row is made or email sent. Who it emails is the register's rows " +
        "Publish has told, each at their own account's address.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/email/route.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "Whether the CALLER facilitates this group. The audience is the group's roster, read " +
        "from the enrolment rows.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/email/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built from the group's own `courseEnrolments` rows by a query this route runs, with " +
        "each uid coming off a document id rather than off a recipient-shaped field.",
      why:"The group's members, built from its enrolment rows by a query this route runs.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/notice/route.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "gate",
      why:"The same question about the caller, on the notice lane rather than the ordinary one.",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/notice/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The same enrolment-derived roster as the ordinary group email, on the notice lane, " +
        "built the same way from document ids.",
      why:
        "The same enrolment-derived roster, on the notice lane, under its own visible marker " +
        "and cap.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#local:peopleRecipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The people `loadPublishPlan` (src/lib/courses/allocationPublish.ts) found owed their group's email: " +
        "the run's accepted rows this caller is served, each with an active enrolment in a group, no " +
        "`allocatedEmailAt` and no card that says they gave their place back (`gaveTheirPlaceBack`), at the " +
        "account's own address. The plan sends nothing, so the scan does not read it.",
      why:
        "Each person placed in a group and not yet told, emailed their own group once. Nothing in the " +
        "request names a recipient: the body carries only how many emails the board showed.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#local:movedRecipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The people `loadPublishPlan` found told about a group and moved since: the run's accepted rows this caller " +
        "is served, each with an active seat that Publish told (`placementIsTold`) in a group other than the one it was " +
        "told about (`movedSinceTold`, from `toldGroupId`), and no card that says they gave their place back, at the " +
        "account's own address. The plan sends nothing, so the scan does not read it.",
      why:
        "Each person told their group and moved since, emailed \"You’ve moved\" about the group they are in now, once. " +
        "Nothing in the request names a recipient: the body carries only how many emails the board showed.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#local:leftRecipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The facilitators `loadPublishPlan` found owed a no-longer-in email: `facilitatorUids` of each live group " +
        "(written by src/app/api/courses/groups/[groupId]/facilitators/route.ts) with a `facilitating__` marker in " +
        "courseNudges, of a group somebody this press tells they have moved was told about, or whose earlier " +
        "announcement failed, less the programme's lead, at each account's own address.",
      why:
        "Each facilitator told about a group, told once per person who has moved out of it, never where they went. The " +
        "request names nobody.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#local:facilitatorRecipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The facilitators `loadPublishPlan` found owed their email: `facilitatorUids` of each live group on " +
        "the run with somebody placed in it (written by src/app/api/courses/groups/[groupId]/facilitators/route.ts), " +
        "less those with a `facilitating__` marker in courseNudges, at each account's own address.",
      why:
        "Each facilitator of a group with people in it, told once per group that they are facilitating it. " +
        "The request names nobody.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocation/publish/route.ts#local:joinedRecipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "The facilitators `loadPublishPlan` found owed a who-joined email: `facilitatorUids` of each live group " +
        "with a `facilitating__` marker in courseNudges, of a group in which this press tells somebody new or " +
        "whose earlier announcement failed, less the programme's lead, at each account's own address.",
      why:
        "Each facilitator already told about a group, told once per person who has joined it since. The " +
        "request names nobody.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/applications/[uid]/decide/route.ts#run.admissionsReviewerUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "Whether the CALLER may decide this application. The applicant is the recipient, and " +
        "they come from the row being decided.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/email/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Resolved by the shared cohort-audience helper from the run's own enrolment rows. The " +
        "uids come off document ids inside that helper, so this file names no source the scan " +
        "can see.",
      why:
        "The run's members, resolved by the shared cohort-audience helper from enrolment " +
        "rows.",
    },
  ],
  [
    "src/lib/courses/leaveRun.ts#data.completerUids",
    {
      reads: 2,
      origin: "record",
      why:
        "Read off a mirrored week card to check it is the leaving member's own before the leave " +
        "deletes it, since a card's id says nothing about who made it. Not a recipient list.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/updates/route.ts#audience.recipients",
    {
      reads: 5,
      origin: "assembled",
      sourceOutsideScan:
        "Built by updateEmailAudience (src/lib/courses/updates/audience.ts): for everyone or one group, the " +
        "shared cohort-audience helper over the run's own enrolment rows, the group named by the update and " +
        "checked to be one of the run's live groups; for the facilitators, the facilitatorUids of the run's " +
        "live groups (written by src/app/api/courses/groups/[groupId]/facilitators/route.ts), each held to " +
        "their bar. Nothing in the request names a recipient.",
      why:
        "Who an update's email reaches, counted by the same function the composer's number comes from; " +
        "the request carries only who the update is to and that number.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/updates/route.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "Whether the CALLER facilitates a live group of the run, which lets them write to that group. " +
        "The audience comes from updateEmailAudience.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/updates/route.ts#local:recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/courses/runs/[runId]/updates/route.ts#audience.recipients"],
      why: "The same audience, kept for the dispatch once every refusal has passed.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts#audiences.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by tellAudiences (src/lib/courses/weekEdit/notice.ts): the shared notice audience over the run's " +
        "own enrolment rows (resolveNoticeAudience), less the presser, narrowed to the choice: everybody, the " +
        "people whose group reads the run's week (from the run's live groups and their own copies), or the " +
        "people with work on the week (from the run's own progress, answer and pick rows). The request names " +
        "only the choice and the number it was shown.",
      why:
        "Who a notice about a change to a week reaches, counted by the same function the preview's numbers " +
        "come from; the press is refused when the two no longer agree.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts#local:recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: ["src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts#audiences.recipients"],
      why: "The chosen audience, kept for the dispatch once every refusal has passed.",
    },
  ],
  [
    "src/app/api/events/[id]/broadcast/route.ts#event.collaboratorUids",
    {
      reads: 2,
      origin: "gate",
      why:
        "Whether the CALLER may broadcast about this event. The audience is a query over " +
        "`eventRsvps`, never this array.",
    },
  ],
  [
    "src/app/api/events/[id]/rsvp/route.ts#payload.email",
    {
      reads: 2,
      origin: "caller",
      filteredBy: "verifyRecaptcha(recaptchaToken)",
      why:
        "A stranger types the address their own confirmation goes to, which is what an RSVP " +
        "is. The send carries a per-IP throttle, reCAPTCHA, and a per-address throttle " +
        "behind the captcha.",
    },
  ],
  [
    "src/app/api/newsletter/[id]/send/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "A query this route runs over `subscriptions` for the confirmed, subscribed rows of " +
        "the newsletter channel. The addresses come off those documents, not off the request.",
      why:
        "The confirmed, subscribed rows of the newsletter channel, from a query this route " +
        "runs over `subscriptions`.",
    },
  ],
  [
    "src/app/api/register/resend/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "rateLimit(`resend:email:${email}`",
      why:
        "The same address again. This route can only ever mail an address that " +
        "already holds an unverified registration row, so it addresses " +
        "nobody new.",
    },
  ],
  [
    "src/app/api/register/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "verifyRecaptcha(recaptchaToken)",
      why:
        "A stranger types the address the verification link goes to, which is what " +
        "registering is. Gated by reCAPTCHA and by throttles on both the address and the " +
        "connection.",
    },
  ],
  [
    "src/app/api/subscriptions/route.ts#parsed.email",
    {
      reads: 2,
      origin: "caller",
      filteredBy: "rateLimit(`subscriptions:ip:${ip}`",
      why:
        "The public subscribe form's address, with a per-IP throttle and a sixty-second " +
        "per-address cooldown. The mail it sends is the confirmation, which goes to the " +
        "address typed; `tests/subscriptions-consent.test.mjs` executes the route and " +
        "pins what it answers.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify-member/route.ts#local:recipient",
    {
      reads: 1,
      origin: "assembled",
      why:"The single resolved user, looked up from the uid the refusal above already bounded.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify-member/route.ts#payload.uid",
    {
      reads: 2,
      origin: "caller",
      filteredBy: "if (!onTask)",
      why:
        "The one uid the request names. It is refused unless it is on the task, " +
        "before anything is composed, so a uid that is not on the task never reaches " +
        "a message.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify-member/route.ts#task.completerUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:"One half of the `onTask` refusal that bounds the uid above.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify-member/route.ts#task.pendingNotifyUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The per-uid queue the Notify button empties, read AFTER the `onTask` refusal, so " +
        "even on a personal task whose creator may write this field freely the only uid it " +
        "carries through is one already on the roster.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify-member/route.ts#task.reviewerUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The other half of the same refusal: a uid in either array passes, a uid in neither " +
        "is refused before a message is composed.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify/route.ts#comment.mentions",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "onTaskRoster(comment.mentions, task)",
      why:
        "The comment's author writes `mentions`, so the route filters it against the task " +
        "roster before it becomes a recipient list. The composer offers the task roster and " +
        "nothing else.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify/route.ts#local:recipientUids",
    {
      reads: 1,
      origin: "assembled",
      why:
        "The keys of `reasonByUid`, which is the filtered mentions plus, on request, the two " +
        "roster arrays above. Every uid in it came from one of them.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify/route.ts#task.completerUids",
    {
      reads: 3,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The task's own completer list: the access gate, and the recipients of a " +
        "forceEmailCompleters notify. A member may only ever put themselves in it.",
    },
  ],
  [
    "src/app/api/tasks/[id]/notify/route.ts#task.reviewerUids",
    {
      reads: 3,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The same array on the other side of the task, pinned empty on a personal task by " +
        "both the create and the update rule.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-for-review/route.ts#payload.reviewerUids",
    {
      reads: 2,
      origin: "caller",
      filteredBy: "requestedReviewerUids.filter((u) => allowed.has(u))",
      why:
        "The request's own narrowing, so one reviewer can be asked rather than all of them. " +
        "It is intersected with the computed set, which is itself roster-scoped, so the " +
        "result is on the roster too.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-for-review/route.ts#s.reviewerUids",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "onTaskRoster(s.reviewerUids, task)",
      why:
        "A subtask's reviewer list, read out of `task.subtasks`, which sits in the narrow " +
        "band every completer may write and which a personal task's creator rewrites freely. " +
        "It is filtered against the task roster before it is used.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-for-review/route.ts#subtaskInfo.reviewerUids",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: [
        "src/app/api/tasks/[id]/send-for-review/route.ts#s.reviewerUids",
      ],
      why:
        "`findSubtask`'s return value, which is the filtered list. Registered separately so a " +
        "future reader that skips `findSubtask` cannot inherit its entry.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-for-review/route.ts#task.completerUids",
    {
      reads: 1,
      origin: "gate",
      why:
        "The access gate only. Completers are not recipients of a review request: the people " +
        "asked to review are.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-for-review/route.ts#task.reviewerUids",
    {
      reads: 3,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The task-level reviewer list, the fallback when the subtask names none, and the " +
        "access gate. Pinned empty on a personal task by firestore.rules.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-initial-notifications/route.ts#local:recipientList",
    {
      reads: 1,
      origin: "assembled",
      why:"The union of the two roster arrays above, de-duplicated. Nothing else can enter it.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-initial-notifications/route.ts#task.completerUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "Everyone the task was assigned to, told once that they are on it. The route reads no " +
        "subcollection and no request-supplied list at all.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-initial-notifications/route.ts#task.reviewerUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The other half of the same one-off announcement, read from the task document rather " +
        "than from anything the request carried.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#local:recipientList",
    {
      reads: 1,
      origin: "assembled",
      why:"The same set as an array, which is what the send loop walks.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#local:recipientSet",
    {
      reads: 1,
      origin: "assembled",
      why:
        "The task's completers, its reviewers, and the filtered reviewers of each signoff row " +
        "on the block, minus the actor.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#s.approvedByReviewerUids",
    {
      reads: 3,
      origin: "record",
      why:
        "Who approved a row. Compared against the filtered reviewer list to decide whether " +
        "the block is done; never added to a recipient set.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#s.questionedByReviewerUids",
    {
      reads: 2,
      origin: "record",
      why:
        "Who raised an outstanding question on a row. Read only to refuse sending an outcome " +
        "while one is open.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#s.rejectedByReviewerUids",
    {
      reads: 3,
      origin: "record",
      why:"Who rejected a row. Read only to sort the row into the email's rejected list.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#s.reviewerUids",
    {
      reads: 5,
      origin: "caller",
      filteredBy: "reviewerUids: onTaskRoster(s.reviewerUids, task)",
      why:
        "The same subtask array, deciding three things at once: who this route mails, whether " +
        "the block's reviews are complete, and whether the CALLER may press the button. " +
        "Filtered once where the rows are read, so all three ask the roster.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#task.completerUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:
        "The access gate, and the recipients: everybody who did the work is told the review " +
        "outcome.",
    },
  ],
  [
    "src/app/api/tasks/[id]/send-review-outcome/route.ts#task.reviewerUids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/features/tasks/taskMutations.ts",
      why:"The task-level reviewers, the other half of the recipient set, and the access gate.",
    },
  ],
  [
    "src/app/api/verify-email/send/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "rateLimit(`verify-email-send:ip:${ip}`",
      why:
        "The university address an account claims. Throttled per connection and per actor, " +
        "and the proof it starts can only ever be completed by the account " +
        "that started it.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/notify-copy-edited/route.ts#local:recipientUids",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by walking the circulation's own `responses` subcollection and taking each " +
        "document id. The server queried it; nothing in the request names anybody.",
      why:
        "Built by walking the circulation's own `responses` subcollection and taking each " +
        "document's id. The server queried it; nothing in the request names anybody.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#body.recipientUids",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "isEligibleRecipient(",
      why:
        "Adding recipients to a circulation that is already out, gated on " +
        "`circulateWorksheet` and filtered against live user documents exactly as the create " +
        "is.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      why:"The parsed body list before that filter, the object the read above comes off.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#recipients.uids",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: [
        "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#body.recipientUids",
      ],
      why:"The parsed body list, read to look up roles and then reduced to `eligible`.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts#circulation.reviewerUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/app/api/worksheets/circulations/route.ts",
      why:
        "The staff on the circulation, told a response came in. The document has no client " +
        "create path, and this array was filtered when it was written.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts#outcome.reviewerUids",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: [
        "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts#circulation.reviewerUids",
      ],
      why:
        "The same staff array, carried out of the transaction minus the submitter themselves, " +
        "so a recipient who is also staff is not told about their own submission.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/route.ts#body.recipientUids",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "isEligibleRecipient(",
      why:
        "Circulating a worksheet IS choosing who receives it, so the list arrives in the body " +
        "by design. The caller holds `circulateWorksheet`, and every uid is checked against " +
        "its live user document before a task is minted for it.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/route.ts#body.reviewerUids",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "ineligibleReviewer",
      why:
        "The staff the sender names beside themselves. A named uid that fails the live " +
        "library-tier check refuses the whole request rather than being dropped, because a " +
        "circulation created with a reviewer silently missing is a queue nobody empties.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/route.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      why:
        "The parsed body list before the eligibility filter, which is the object the two " +
        "reads above come off.",
    },
  ],
  [
    "src/app/api/worksheets/circulations/route.ts#recipients.uids",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: [
        "src/app/api/worksheets/circulations/route.ts#body.recipientUids",
      ],
      why:
        "The parsed body list, read to look up each uid's live role before the eligibility " +
        "filter reduces it to `eligible`.",
    },
  ],
  [
    "src/lib/email/courseFacilitatorEmails.ts#run.runFacilitatorUids",
    {
      reads: 1,
      origin: "gate",
      why:"Whether the CALLER may address a whole run. Not an audience.",
    },
  ],
  [
    "src/lib/email/eventAnnouncement.ts#audience.recipients",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: [
        "src/lib/email/eventAnnouncement.ts#local:recipients",
      ],
      sourceOutsideScan:
        "Built here from a query over the events notification row and, for a public event, " +
        "the guest subscriptions. Nothing in a request reaches it.",
      why:
        "The announcement audience, resolved from the subscriptions and members queries this " +
        "module runs for itself: once by the inline send, and once by `announcementReach`, " +
        "which only counts it for the Publish confirm and sends nothing.",
    },
  ],
  [
    "src/lib/email/eventAnnouncement.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      why:
        "Built here from a query over the events notification row and, for a public event, " +
        "the guest subscriptions. Nothing in a request reaches it.",
    },
  ],
  [
    "src/lib/email/send.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "This is the transport. The `to` field arrives already decided by whichever caller " +
        "above chose it, and normalising a string into an array names nobody new.",
      why:
        "The transport's own normalisation of the `to` field it was handed. It chooses " +
        "nobody: every caller above decided that already.",
    },
  ],
  [
    "src/lib/push/rowAudience.ts#owners.uids",
    {
      reads: 2,
      origin: "roster",
      writtenBy: "src/lib/push/rowAudience.ts",
      why:
        "The audience of a notification ROW, built here by querying who has that row's push " +
        "cell switched on. Nothing in a request reaches it. Read by the send, and by " +
        "`countRowPushAudience`, which asks the same cell of the same owners and notifies nobody.",
    },
  ],
  [
    "src/lib/scheduler/jobs/eventAnnouncements.ts#audience.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: [
        "src/lib/email/eventAnnouncement.ts#local:recipients",
      ],
      why:
        "The same audience, consumed by the job that delivers a queued announcement one " +
        "marker-claimed recipient at a time.",
    },
  ],
  [
    "src/lib/scheduler/jobs/eventAnnouncements.ts#local:recipientKey",
    {
      reads: 2,
      origin: "assembled",
      sourceOutsideScan:
        "A per-recipient marker key, so a job that dies mid-send resumes without telling " +
        "anybody twice. It names a recipient the audience above already chose.",
      why:
        "A per-recipient marker key, so a job that dies mid-send resumes without telling " +
        "anybody twice. It names a recipient the audience above already chose.",
    },
  ],
  [
    "src/lib/scheduler/jobs/eventAnnouncements.ts#owners.uids",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: [
        "src/lib/push/rowAudience.ts#owners.uids",
      ],
      why:
        "The push half of the same audience, built by the row-audience helper rather than by " +
        "anything in a request.",
    },
  ],
  [
    "src/lib/worksheets/notify.ts#args.recipientUids",
    {
      reads: 2,
      origin: "derived",
      derivedFrom: [
        "src/app/api/worksheets/circulations/route.ts#body.recipientUids",
        "src/app/api/worksheets/circulations/[circulationId]/recipients/route.ts#body.recipientUids",
      ],
      why:
        "The shared notify helper takes a finished list. Its callers are the routes above, " +
        "all of which filtered before minting a task for each uid.",
    },
  ],
  [
    "src/lib/worksheets/notify.ts#args.recipients",
    {
      reads: 1,
      origin: "derived",
      derivedFrom: [
        "src/lib/worksheets/notify.ts#args.recipientUids",
      ],
      why:"The same list under the other name the argument object carries it as.",
    },
  ],
  [
    "src/lib/worksheets/notify.ts#local:recipients",
    {
      reads: 1,
      origin: "assembled",
      why:"The de-duplicated form of the argument above, which is what the send loop walks.",
    },
  ],  // The person going to another group's session for a week, at once, on an
  // intake's course: the session's own uid names the person, and the people
  // the swap emails are the two groups' facilitators, read on the server.
  [
    "src/lib/courses/fourChoices/swap.ts#input.uid",
    {
      reads: 12,
      origin: "caller",
      filteredBy: "if (!read.ok) return NO_SWAP;",
      why:
        "The person going to another session, the session's own uid on their own press, never sent in the body. " +
        "Refused unless they hold an active learner's place in a group of the run, told and named in it (`readVisitFacts`, " +
        "`placementIsNamedTo`), on an intake's course. They are never emailed: every recipient is a facilitator of one of " +
        "the two groups, read on the server. The other reads are the same facts read again inside the save, the key of " +
        "the stored count of presses (`visitLimitsIn`), the quiet withdrawal of a request still waiting about a visit it " +
        "replaces, and the actor of the sends and the History rows, which email nobody.",
    },
  ],
  [
    "src/lib/courses/fourChoices/swap.ts#plan.recipients",
    {
      reads: 1,
      origin: "assembled",
      sourceOutsideScan:
        "Built by `visitRecipients` (`src/lib/courses/visit/plan.ts`) inside the transaction from the facilitators named on " +
        "the host's and their own group's documents, each held to the standing the role is appointed behind, with an " +
        "address, never the person (who pressed) and never somebody not yet named to them.",
      why: "The people the person's own swap emails: the host's facilitators and their own group's.",
    },
  ],
  [
    "src/lib/courses/facilitating/add.ts#group.facilitatorUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/lib/courses/groupFacilitators.ts",
      why:
        "The facilitators of each live group of the intake's run, written by the group's own facilitators route, never by the " +
        "request: read only to say who already facilitates a group (the found card's line and the add's refusal). Nobody is " +
        "emailed from them.",
    },
  ],
  [
    "src/lib/courses/facilitating/add.ts#entry.coLeadUids",
    {
      reads: 1,
      origin: "roster",
      writtenBy: "src/lib/applications/intakes/write.ts",
      why:
        "The intake's co-leads on the term's stored entry, written only by an admin through the intake's own writer, never by " +
        "this request: handed to `roleOnIntake` inside the add's transaction to ask again whether the caller may add, as the " +
        "route's gate asked. Nobody is emailed from them.",
    },
  ],
  [
    "src/lib/courses/facilitating/add.ts#input.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "if (input.email) {",
      why: "Whether to email the person added as a facilitator: a yes or a no, which names nobody.",
    },
  ],
  [
    "src/lib/courses/facilitating/addEmail.ts#input.uid",
    {
      reads: 6,
      origin: "caller",
      filteredBy: "if (!claim.ok) return { kind: \"refused\", error: claim.refusal };",
      why:
        "The one person the email asks when they are free, named by an admin or the intake's lead (asked before the body is " +
        "read): the email goes only once the claim on THEIR standing on this run passes (it holds, their availability is " +
        "needed, no ask yet today), to that account's own address and nobody else.",
    },
  ],
  // A piece asked for again: the ask's email goes to the one person asked, by the uid the asking route's
  // gate admitted, at their own account's address.
  [
    "src/lib/courses/askAgain/email.ts#input.uid",
    {
      reads: 3,
      origin: "caller",
      filteredBy: "db.collection(\"users\").doc(input.uid).get()",
      why:
        "The person asked, named by uid in the asking route's body and admitted by the one gate on whose work and who may " +
        "ask (an admin, the course's lead, a facilitator of the person's group) before anything is written; the email goes " +
        "to that one account's own address and to nobody else. The third read hands the same uid to the reader of the " +
        "course's leads (`leadNameForThePerson`), only so a lead among them is said as you: it sends nothing and adds " +
        "nobody to the email.",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/test/route.ts#body.email",
    {
      reads: 1,
      origin: "caller",
      filteredBy: "const kind = D.TESTED_EMAIL_KINDS.find((each) => each === body?.email);",
      why:
        "Which email is to go as a test: one a decision on an application to facilitate sends (\"yes\", \"no\" or " +
        "\"co-facilitator\") or putting a co-facilitator back (\"put-back\"), each of which names nobody. The test goes to the " +
        "address on the caller's own session and nowhere else.",
    },
  ],
]);

// ---------------------------------------------------------------------------
// 1. The chokepoint, executed
// ---------------------------------------------------------------------------

const { loadTs: loadChokepoint } = createLoader({
  stubs: new Map([["server-only", "export {};"]]),
});
const { taskRoster, onTaskRoster } = await loadChokepoint("lib/tasks/recipientScope.ts");

describe("the chokepoint", () => {
  const task = { completerUids: ["doer1", "doer2"], reviewerUids: ["rev1", "doer1"] };

  test("the roster is both arrays, as one set", () => {
    assert.deepEqual([...taskRoster(task)].sort(), ["doer1", "doer2", "rev1"]);
    assert.deepEqual([...taskRoster({})], []);
    assert.deepEqual([...taskRoster({ completerUids: "nope", reviewerUids: null })], []);
  });

  test("an off-roster uid is dropped and an on-roster one is kept, in order", () => {
    assert.deepEqual(onTaskRoster(["rev1", "stranger", "doer2"], task), ["rev1", "doer2"]);
    assert.deepEqual(onTaskRoster(["stranger", "nobody"], task), []);
  });

  test("duplicates and non-strings cannot inflate the list", () => {
    assert.deepEqual(onTaskRoster(["doer1", "doer1", 7, null, "", "doer1"], task), ["doer1"]);
    assert.deepEqual(onTaskRoster("doer1", task), []);
    assert.deepEqual(onTaskRoster(undefined, task), []);
  });

  test("a personal task admits only its own creator", () => {
    const personal = { completerUids: ["me"], reviewerUids: [] };
    assert.deepEqual(onTaskRoster(["victim1", "victim2", "me"], personal), ["me"]);
  });
});

// ---------------------------------------------------------------------------
// 2. The three routes, executed
// ---------------------------------------------------------------------------

/** Every `serverTimestamp()` in this file resolves to this instant. */
const STAMP = new Date("2026-09-09T09:00:00Z");

const ROUTE_STUBS = new Map([
  ["server-only", "export {};"],
  [
    "next/server",
    "export const NextResponse = {\n" +
      "  json(body, init) {\n    return { status: (init && init.status) || 200, body };\n  },\n};",
  ],
  [
    "firebase-admin/firestore",
    "export const FieldValue = {\n" +
      "  serverTimestamp: () => ({ __op: 'serverTimestamp' }),\n" +
      "  arrayRemove: (...values) => ({ __op: 'arrayRemove', values }),\n};\n" +
      "export const Timestamp = { fromDate: (date) => ({ __ts: date }) };",
  ],
  ["@/lib/firebase/admin", "export function getAdminDb() {\n  return globalThis.__db;\n}"],
  [
    "@/lib/firebase/session",
    "export async function getCurrentUser() {\n  return globalThis.__viewer;\n}",
  ],
  [
    "@/lib/email/send",
    "export async function sendEmail(args) {\n  (globalThis.__sent ||= []).push(args);\n}",
  ],
  [
    "@/lib/push/taskNotifications",
    "export async function mirrorTaskEmailToPush(uid, payload) {\n" +
      "  (globalThis.__pushed ||= []).push({ uid, ...payload });\n}",
  ],
  [
    "@/lib/firestore/taskEmailConfig",
    "export async function isTaskEmailEnabled() {\n  return true;\n}",
  ],
]);

const { loadTs } = createLoader({ stubs: ROUTE_STUBS });

/** A Firestore small enough to read: addressed documents, `getAll`, subcollection queries. */
function makeDb(seed) {
  const docs = new Map(Object.entries(seed).map(([path, data]) => [path, { ...data }]));
  const snapshot = (path) => {
    const data = docs.get(path);
    return {
      id: path.split("/").pop(),
      path,
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
    };
  };
  const query = (path, filters) => ({
    where: (field, op, value) => query(path, [...filters, [field, op, value]]),
    async get() {
      const out = [];
      for (const [docPath, data] of docs) {
        if (!docPath.startsWith(`${path}/`)) continue;
        if (docPath.slice(path.length + 1).includes("/")) continue;
        const ok = filters.every(([field, op, value]) => {
          const actual = (data ?? {})[field];
          if (op === "in") return Array.isArray(value) && value.includes(actual);
          if (op === ">=") return true; // no test here turns on a time bound
          return actual === value;
        });
        if (ok) out.push(snapshot(docPath));
      }
      return { docs: out, empty: out.length === 0, size: out.length };
    },
  });
  let added = 0;
  const collectionRef = (path) => ({
    path,
    doc: (id) => docRef(`${path}/${id}`),
    async add(data) {
      added += 1;
      docs.set(`${path}/auto${added}`, { ...data });
      return docRef(`${path}/auto${added}`);
    },
    ...query(path, []),
  });
  const docRef = (path) => ({
    id: path.split("/").pop(),
    path,
    collection: (name) => collectionRef(`${path}/${name}`),
    async get() {
      return snapshot(path);
    },
    async update(patch) {
      const next = { ...(docs.get(path) ?? {}) };
      for (const [key, value] of Object.entries(patch)) {
        next[key] = value && value.__op === "serverTimestamp" ? STAMP : value;
      }
      docs.set(path, next);
    },
  });
  const apply = (path, patch) => {
    const next = { ...(docs.get(path) ?? {}) };
    for (const [key, value] of Object.entries(patch)) {
      next[key] = value && value.__op === "serverTimestamp" ? STAMP : value;
    }
    docs.set(path, next);
  };
  return {
    docs,
    collection: collectionRef,
    async getAll(...refs) {
      return refs.map((ref) => snapshot(ref.path));
    },
    async runTransaction(body) {
      const writes = [];
      const result = await body({
        get: async (ref) => snapshot(ref.path),
        set: (ref, patch) => writes.push([ref.path, patch]),
        update: (ref, patch) => writes.push([ref.path, patch]),
      });
      for (const [path, patch] of writes) apply(path, patch);
      return result;
    },
  };
}

const TASKS = join("app", "api", "tasks", "[id]");
const { POST: notify } = await loadTs(join(TASKS, "notify", "route.ts"));
const { POST: sendForReview } = await loadTs(join(TASKS, "send-for-review", "route.ts"));
const { POST: sendReviewOutcome } = await loadTs(join(TASKS, "send-review-outcome", "route.ts"));

const ctx = (id) => ({ params: Promise.resolve({ id }) });
const jsonRequest = (body) => ({ json: async () => body });

/** Four accounts, three of them strangers to whatever task is under test. */
function people() {
  const person = (uid, name) => ({ uid, email: `${uid}@example.com`, displayName: name });
  return {
    "users/attacker": person("attacker", "Mal"),
    "users/victim1": person("victim1", "Vic One"),
    "users/victim2": person("victim2", "Vic Two"),
    "users/mate": person("mate", "Team Mate"),
  };
}

function reset() {
  globalThis.__sent = [];
  globalThis.__pushed = [];
}

const addressed = () => (globalThis.__sent ?? []).map((m) => m.to).sort();
const pushedTo = () => (globalThis.__pushed ?? []).map((m) => m.uid).sort();

describe("the mention list cannot name somebody who is not on the task", () => {
  test("a pending account does not reach the route at all", async () => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "pending", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t0": {
        title: "x",
        source: "personal",
        visibility: "assignees-only",
        creatorUid: "attacker",
        completerUids: ["attacker"],
        reviewerUids: [],
      },
      "tasks/t0/comments/c1": { authorUid: "attacker", bodyMarkdown: ".", mentions: ["victim1"] },
    });
    const res = await notify(jsonRequest({ commentId: "c1" }), ctx("t0"));
    assert.equal(res.status, 403, "the approved-account floor is the outer layer here");
    assert.deepEqual(addressed(), []);
  });

  test("an approved member's personal to-do reaches nobody but itself", async (t) => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t1": {
        title: "Your NAISI account needs re-verification",
        source: "personal",
        visibility: "assignees-only",
        creatorUid: "attacker",
        completerUids: ["attacker"],
        reviewerUids: [],
      },
      "tasks/t1/comments/c1": {
        authorUid: "attacker",
        bodyMarkdown: "Confirm at naisi-verify.example",
        mentions: ["victim1", "victim2"],
      },
    });
    const res = await notify(jsonRequest({ commentId: "c1" }), ctx("t1"));
    t.diagnostic(JSON.stringify(res.body));
    assert.deepEqual(addressed(), [], "an off-roster uid was emailed");
    assert.deepEqual(pushedTo(), [], "an off-roster uid was pushed to");
    assert.equal(res.body.skipped, "no recipients");
  });

  test("a real mention on a shared task still lands, and only that one", async () => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t2": {
        title: "Term plan",
        source: "committee",
        visibility: "assignees-only",
        creatorUid: "mate",
        completerUids: ["attacker", "mate"],
        reviewerUids: [],
      },
      "tasks/t2/comments/c1": {
        authorUid: "attacker",
        bodyMarkdown: "@Team Mate could you look?",
        mentions: ["mate", "victim1", "victim2"],
      },
    });
    await notify(jsonRequest({ commentId: "c1" }), ctx("t2"));
    assert.deepEqual(addressed(), ["mate@example.com"]);
    assert.deepEqual(pushedTo(), ["mate"]);
  });
});

describe("a subtask's reviewer list cannot name somebody who is not on the task", () => {
  test("send-for-review refuses a forged subtask reviewer list", async () => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t3": {
        title: "Action required on your membership",
        source: "personal",
        visibility: "assignees-only",
        creatorUid: "attacker",
        completerUids: ["attacker"],
        reviewerUids: [],
        subtasks: [
          {
            id: "s1",
            title: "Confirm your details at naisi-verify.example",
            reviewerUids: ["victim1", "victim2"],
          },
        ],
      },
    });
    const res = await sendForReview(jsonRequest({ subtaskId: "s1" }), ctx("t3"));
    assert.deepEqual(addressed(), [], "a forged subtask reviewer was emailed");
    assert.deepEqual(pushedTo(), [], "a forged subtask reviewer was pushed to");
    assert.equal(res.status, 400, "the route should find no reviewer to notify");
  });

  test("a real subtask reviewer on a shared task is still asked", async () => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t4": {
        title: "Term plan",
        source: "committee",
        visibility: "assignees-only",
        creatorUid: "mate",
        completerUids: ["attacker"],
        reviewerUids: ["mate"],
        subtasks: [{ id: "s1", title: "Draft the agenda", reviewerUids: ["mate", "victim1"] }],
      },
    });
    await sendForReview(jsonRequest({ subtaskId: "s1" }), ctx("t4"));
    assert.deepEqual(addressed(), ["mate@example.com"]);
  });
});

describe("a signoff row's reviewer list cannot name somebody who is not on the task", () => {
  /** A sealed block with one completion row and one signoff row, both decided. */
  function block(signoffReviewers) {
    return {
      blocks: [
        { id: "b1", name: "Week one", sealState: "sealed", sealedAt: null, reviewPassSentAt: null },
      ],
      subtasks: [
        {
          id: "s1",
          blockId: "b1",
          title: "Draft the agenda",
          roleHint: "completer",
          reviewerUids: [],
          approvedByReviewerUids: [],
          questionedByReviewerUids: [],
          rejectedByReviewerUids: [],
          done: true,
        },
        {
          id: "s2",
          blockId: "b1",
          title: "Sign off",
          roleHint: "reviewer",
          reviewerUids: signoffReviewers,
          approvedByReviewerUids: [],
          questionedByReviewerUids: [],
          rejectedByReviewerUids: [],
          done: true,
        },
      ],
    };
  }

  test("send-review-outcome refuses a forged signoff reviewer list", async () => {
    reset();
    globalThis.__viewer = { uid: "attacker", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t5": {
        title: "Your NAISI membership was reviewed",
        source: "personal",
        visibility: "assignees-only",
        creatorUid: "attacker",
        completerUids: ["attacker"],
        reviewerUids: [],
        ...block(["attacker", "victim1", "victim2"]),
      },
    });
    const res = await sendReviewOutcome(jsonRequest({ blockId: "b1" }), ctx("t5"));
    assert.equal(res.status, 200, `the route refused for another reason: ${JSON.stringify(res.body)}`);
    assert.deepEqual(addressed(), [], "a forged signoff reviewer was emailed");
    assert.deepEqual(pushedTo(), [], "a forged signoff reviewer was pushed to");
  });

  test("the people on the task still hear the outcome", async () => {
    reset();
    globalThis.__viewer = { uid: "mate", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t6": {
        title: "Term plan",
        source: "committee",
        visibility: "assignees-only",
        creatorUid: "mate",
        completerUids: ["attacker"],
        reviewerUids: ["mate"],
        ...block(["mate", "victim1"]),
      },
    });
    const res = await sendReviewOutcome(jsonRequest({ blockId: "b1" }), ctx("t6"));
    assert.equal(res.status, 200, `the route refused: ${JSON.stringify(res.body)}`);
    assert.deepEqual(addressed(), ["attacker@example.com"], "the completer was not told");
  });
});

describe("the review gate counts only reviewers who are still on the task", () => {
  /**
   * `s.reviewerUids` is filtered where the rows are READ, so the completion
   * gate's `required` set is the filtered array too. A row whose reviewers
   * have all left the task therefore reads as ungated rather than blocking the
   * block forever: those people can no longer see the task, let alone approve
   * a row on it, so a block waiting on them could never be released. Pinned
   * here so it is a decision rather than a side effect.
   */
  test("a completion row whose reviewers all left the task does not block the block", async () => {
    reset();
    globalThis.__viewer = { uid: "mate", role: "member", suRecognised: false };
    globalThis.__db = makeDb({
      ...people(),
      "tasks/t7": {
        title: "Term plan",
        source: "committee",
        visibility: "assignees-only",
        creatorUid: "mate",
        completerUids: ["attacker"],
        reviewerUids: ["mate"],
        blocks: [
          { id: "b1", name: "Week one", sealState: "sealed", sealedAt: null, reviewPassSentAt: null },
        ],
        subtasks: [
          {
            id: "s1",
            blockId: "b1",
            title: "Draft the agenda",
            roleHint: "completer",
            // `victim1` was a reviewer on this row and has since been taken off
            // the task, so nothing they left behind can approve it.
            reviewerUids: ["victim1"],
            approvedByReviewerUids: [],
            questionedByReviewerUids: [],
            rejectedByReviewerUids: [],
            done: true,
          },
          {
            id: "s2",
            blockId: "b1",
            title: "Sign off",
            roleHint: "reviewer",
            reviewerUids: ["mate"],
            approvedByReviewerUids: [],
            questionedByReviewerUids: [],
            rejectedByReviewerUids: [],
            done: true,
          },
        ],
      },
    });
    const res = await sendReviewOutcome(jsonRequest({ blockId: "b1" }), ctx("t7"));
    assert.equal(
      res.status,
      200,
      `the block stayed stuck behind a reviewer who is no longer on the task: ${JSON.stringify(res.body)}`,
    );
    assert.deepEqual(addressed(), ["attacker@example.com"]);
  });
});

// ---------------------------------------------------------------------------
// 3. The tree
// ---------------------------------------------------------------------------

describe("every uid array in a sending file is registered", () => {
  const found = scanRecipientSources(["src/app/api", "src/lib"], assert);

  test("both directions, and the counts agree", () => {
    const missing = [...found.keys()].filter((key) => !RECIPIENT_SOURCES.has(key)).sort();
    assert.deepEqual(
      missing,
      [],
      "A uid array is read in a file that can send, with no entry saying where it comes " +
        "from. Add it to RECIPIENT_SOURCES: `caller` if the person calling the route wrote " +
        "it, and then name the literal that scopes it.",
    );
    const stale = [...RECIPIENT_SOURCES.keys()].filter((key) => !found.has(key)).sort();
    assert.deepEqual(stale, [], "RECIPIENT_SOURCES names a read that is no longer in the tree.");
    for (const [key, entry] of RECIPIENT_SOURCES) {
      assert.equal(
        found.get(key),
        entry.reads,
        `${key} is read ${found.get(key)} times, the registry says ${entry.reads}. A second ` +
          "read must be looked at rather than folded into the entry above it.",
      );
    }
  });

  test("a helper that sends on another file's behalf is one, both ways: exported from a file that sends, and called from another", () => {
    for (const [name, { file, why }] of SENDS_THROUGH) {
      assert.ok(why.length >= 55, `${name}: say why`);
      const source = codeOf(join(REPO_ROOT, file));
      assert.match(source, new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\s*\\(`), `${name} is not exported from ${file}`);
      const others = [...SENDS_THROUGH.keys()].filter((other) => other !== name);
      const sends = SEND_DOORS.test(source) || others.some((other) => new RegExp(`\\b${other}\\s*\\(`).test(source));
      assert.ok(sends, `${file} defines ${name} and sends through no door: it is no sending helper`);
      const callers = [];
      for (const root of ["src/app/api", "src/lib"]) {
        for (const each of walkTs(join(REPO_ROOT, root))) {
          const path = relative(REPO_ROOT, each).split("\\").join("/");
          if (path !== file && new RegExp(`\\b${name}\\s*\\(`).test(codeOf(each))) callers.push(path);
        }
      }
      assert.ok(callers.length > 0, `${name} is called from no other file: take it off the list`);
      // And every file calling it is read by the scan as a sending file.
      for (const caller of callers) assert.ok(SENDS.test(codeOf(join(REPO_ROOT, caller))), `${caller} calls ${name} and is not scanned`);
    }
  });

  test("every entry gives a written reason", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      assert.ok(
        typeof entry.why === "string" && entry.why.trim().length >= 55,
        `${key} needs a real reason, not a placeholder.`,
      );
    }
  });

  test("a caller-written array names the literal that scopes it, and the file carries it", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "caller") continue;
      const file = join(REPO_ROOT, key.split("#")[0]);
      assert.ok(
        typeof entry.filteredBy === "string" && entry.filteredBy.length > 0,
        `${key} is caller-written and must name a filter.`,
      );
      assert.ok(
        withStrings(file).includes(entry.filteredBy),
        `${key} declares the filter ${JSON.stringify(entry.filteredBy)}, which is not in the ` +
          "file. A recipient list the caller wrote reaches a send unscoped.",
      );
    }
  });

  test("a derived array points at entries that exist", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "derived") continue;
      assert.ok(Array.isArray(entry.derivedFrom) && entry.derivedFrom.length > 0, `${key} needs derivedFrom.`);
      for (const source of entry.derivedFrom) {
        assert.ok(
          RECIPIENT_SOURCES.has(source),
          `${key} is derived from ${source}, which is not registered.`,
        );
      }
    }
  });

  test("a list a file assembles for itself has a registered source in that file", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "assembled") continue;
      const [path] = key.split("#");
      if (entry.sourceOutsideScan) {
        assert.ok(
          entry.sourceOutsideScan.trim().length >= 55,
          `${key} says its source is outside the scan, which needs the reason written out.`,
        );
        continue;
      }
      const siblings = [...RECIPIENT_SOURCES.entries()].filter(
        ([other, e]) => other.startsWith(`${path}#`) && e.origin !== "assembled",
      );
      assert.ok(
        siblings.length > 0,
        `${key} is a recipient list this file builds, and nothing else in the file is ` +
          "registered as feeding it. Either its sources are unregistered, which is the gap " +
          "this scan exists to close, or the list comes from somewhere the scan cannot see " +
          "and that has to be written down.",
      );
    }
  });

  test("a roster names where it is written, and that file is real", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "roster") continue;
      assert.ok(typeof entry.writtenBy === "string" && entry.writtenBy.length > 0, `${key} needs writtenBy.`);
      assert.doesNotThrow(
        () => statSync(join(REPO_ROOT, entry.writtenBy)),
        `${key} says it is written by ${entry.writtenBy}, which is not a file.`,
      );
    }
  });

  test("a gate is proved to be a gate, and reaches no recipient", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "gate") continue;
      const [path, field] = key.split("#");
      const source = codeOf(join(REPO_ROOT, path));
      assert.ok(
        source.includes("isNamedWithStanding("),
        `${key} claims to be an authorisation read, but ${path} never calls the eligibility ` +
          "chokepoint. See tests/authority-at-use.test.mjs.",
      );
      assertReachesNoRecipient(source, key, field);
    }
  });

  test("a record of who acted reaches no recipient either", () => {
    for (const [key, entry] of RECIPIENT_SOURCES) {
      if (entry.origin !== "record") continue;
      const [path, field] = key.split("#");
      assertReachesNoRecipient(codeOf(join(REPO_ROOT, path)), key, field);
    }
  });

  test("every origin is one of the six the registry defines", () => {
    const known = new Set(["gate", "roster", "caller", "derived", "record", "assembled"]);
    for (const [key, entry] of RECIPIENT_SOURCES) {
      assert.ok(known.has(entry.origin), `${key} has origin ${entry.origin}, which is not defined.`);
    }
  });
});

/**
 * A `gate` or a `record` claims its array is not an audience. Checked by
 * reading the lines that mention it: none of them may also be building a
 * recipient set or handing something to a send door.
 */
function assertReachesNoRecipient(source, key, field) {
  const name = field.split(".")[1];
  for (const line of source.split("\n")) {
    if (!new RegExp(`\\.${name}\\b`).test(line)) continue;
    for (const marker of RECIPIENT_MARKERS) {
      assert.ok(
        !line.includes(marker),
        `${key} is registered as reaching no recipient, but this line does:\n  ${line.trim()}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 4. The scanner itself
// ---------------------------------------------------------------------------

describe("the scanner still matches what it is meant to", () => {
  const fieldsIn = (source) => {
    const hits = new Map();
    MEMBER_READ.lastIndex = 0;
    let m;
    while ((m = MEMBER_READ.exec(source)) !== null) {
      const key = `${m[1]}.${m[2]}`;
      hits.set(key, (hits.get(key) ?? 0) + 1);
    }
    return hits;
  };

  test("it finds a read, counts repeats, and ignores a definition", () => {
    const hits = fieldsIn(
      [
        "const a = doc.reviewerUids;",
        "const b = doc.reviewerUids;",
        "const c = other.mentions;",
        "const d = payload.uids;",
        "type X = { reviewerUids: string[] };",
      ].join("\n"),
    );
    assert.equal(hits.get("doc.reviewerUids"), 2);
    assert.equal(hits.get("other.mentions"), 1);
    assert.equal(hits.get("payload.uids"), 1);
    assert.equal(hits.size, 3, "a bare property in a type literal is not a read");
  });

  test("a string that reads like a field access is not a read", () => {
    const line = 'const x = isNamedWithStanding(u, "tasks.completerUids", t.completerUids);';
    assert.deepEqual([...fieldsIn(stripSource(line)).keys()], ["t.completerUids"]);
  });

  test("a trailing comment with an apostrophe cannot swallow the file", () => {
    // An apostrophe in a trailing comment must not desync the tokeniser, or
    // the rest of the route reads as nothing and its handlers vanish from the
    // scan. See tests/lib/stripSource.mjs.
    const source = stripSource(
      ["const a = doc.reviewerUids; // don't ask", "const b = other.mentions;"].join("\n"),
    );
    assert.deepEqual([...fieldsIn(source).keys()].sort(), ["doc.reviewerUids", "other.mentions"]);
  });

  test("a send door is recognised in each spelling the tree uses", () => {
    for (const call of [
      "await sendEmail({",
      "void mirrorTaskEmailToPush(uid, {",
      "  sendRsvpEmail({",
      "return notifyWorksheetEvent(db, {",
    ]) {
      SEND_DOORS.lastIndex = 0;
      assert.ok(SEND_DOORS.test(call), `${call} should read as a send`);
    }
    SEND_DOORS.lastIndex = 0;
    assert.equal(SEND_DOORS.test("const sendEmailLabel = 'x';"), false);
  });
});

// ---------------------------------------------------------------------------
// 5. The picker: people named one by one are the scope table's to admit
// ---------------------------------------------------------------------------

/**
 * "WHO IS THIS FOR?" (`src/lib/audience/`) takes a list the caller writes:
 * the tags of a selection, people named one by one (`person:<uid>`) among
 * them. Each is admitted by the scope table (`mayUse` in `scope.ts`) and, for
 * a person, by the world the loader read for that caller (an approved
 * account, for the people who may read the roster), in `pickPeople`, before
 * anybody is resolved. A tag that is not admitted refuses the whole
 * selection, so a refusal says nothing about who exists. A send that takes
 * its people from the picker takes them through `resolveAudience`, which
 * calls `pickPeople`; the walk below holds every future one to that.
 */
const { loadTs: loadPicker } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const pickerScope = await loadPicker("lib/audience/scope.ts");
const pickerResolve = await loadPicker("lib/audience/resolve.ts");

describe("the picker's people named one by one are the scope table's to admit", () => {
  const named = { kind: "person", uid: "someone" };
  const VIEWERS = [
    [{ uid: "p", role: "pending" }, null],
    [{ uid: "r", role: "rejected" }, null],
    [{ uid: "m", role: "member" }, false],
    [{ uid: "c", role: "committee", suRecognised: false }, false],
    [{ uid: "s", role: "committee", suRecognised: true }, true],
    [{ uid: "z", role: "admin" }, true],
  ];

  test("only admins and SU-recognised committee may name anybody, whatever they lead or facilitate", () => {
    for (const [viewer, may] of VIEWERS) {
      const scope = pickerScope.scopeOf(viewer, { leads: ["round:programme"], groups: ["group"] });
      if (may === null) {
        assert.equal(scope, null, `${viewer.role} has a scope`);
        continue;
      }
      assert.equal(pickerScope.mayUse(scope, named), may, `${viewer.role}${viewer.suRecognised ? " (SU)" : ""}`);
    }
  });

  const worldFor = (viewer, nameable) => ({
    viewerUid: viewer.uid,
    scope: pickerScope.scopeOf(viewer),
    term: null,
    tags: [],
    nameable: new Map(nameable.map((uid) => [uid, uid])),
    accounts: new Map(),
    guests: new Map(),
    runs: new Map(),
    holds: new Map(),
    gmailOnly: false,
  });

  test("a name outside the roster the caller may read refuses the whole selection, naming only what failed", () => {
    const committee = worldFor({ uid: "s", role: "committee", suRecognised: true }, ["amara"]);
    const picked = pickerResolve.pickPeople(committee, { include: ["person:amara"], exclude: [] });
    assert.equal(picked.ok, true);
    assert.deepEqual([...picked.people.keys()], ["a:amara"]);
    assert.deepEqual(pickerResolve.pickPeople(committee, { include: ["person:amara", "person:penny"], exclude: [] }), {
      ok: false,
      unknown: ["person:penny"],
    });
    assert.deepEqual(pickerResolve.pickPeople(committee, { include: ["person:amara"], exclude: ["person:penny"] }), {
      ok: false,
      unknown: ["person:penny"],
    });
    // A member's world can name nobody, even somebody on the roster.
    const member = worldFor({ uid: "m", role: "member" }, ["amara"]);
    assert.deepEqual(pickerResolve.pickPeople(member, { include: ["person:amara"], exclude: [] }), { ok: false, unknown: ["person:amara"] });
  });

  test("every file that can send and takes people from the picker resolves them through resolveAudience", () => {
    const PICKER = /\bfrom\s*"@\/lib\/audience\/[\w/]+"/;
    const importers = [];
    for (const root of ["src/app/api", "src/lib"]) {
      for (const file of walkTs(join(REPO_ROOT, root))) {
        const source = codeOf(file);
        if (!PICKER.test(withStrings(file))) continue;
        importers.push({ path: relative(REPO_ROOT, file).split("\\").join("/"), source });
      }
    }
    // The scan is reading: the picker's own routes import it, and send nothing.
    assert.ok(importers.some((each) => each.path === "src/app/api/audience/route.ts"), "the picker's route was not seen importing it");
    for (const { path, source } of importers) {
      SEND_DOORS.lastIndex = 0;
      if (!SEND_DOORS.test(source)) continue;
      assert.ok(
        source.includes("resolveAudience("),
        `${path} sends and takes people from the picker without resolveAudience, so a name the caller wrote could reach a send unadmitted`,
      );
    }
  });
});
