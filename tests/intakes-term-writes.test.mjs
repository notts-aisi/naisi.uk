/**
 * A TERM BEING DESTROYED, OR ARCHIVED, TAKES NO WRITES.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The round destroy marks a term `destroying` and then removes it in pages,
 * so between two pages it is half gone. A writer that went on adding to it
 * (an intake, its run, its side document, question sets) would leave
 * documents hanging from a term whose next page deletes it.
 * `termRefusesWrites` (`src/lib/applications/intakes/writable.ts`) is the one
 * question every writer of a term, an intake or one of a term's collections
 * asks, inside the transaction that writes, of the term that transaction
 * read; archived refuses too, as the combined form's own writers refuse an
 * archived form.
 *
 *  1. THE TREE. Every function under `src/lib/applications/intakes/` that
 *     writes is listed with where it asks, both ways, so a writer another
 *     package adds there has to ask too, or say in writing why it cannot.
 *     An entry that asks is read: the call comes inside `runTransaction`,
 *     after the term is read and before the first write, and its answer is
 *     returned as the refusal.
 *  2. THE QUESTION, as a table, failing closed.
 *  3. THE WRITERS, executed: adding a course to a term, and configuring an
 *     intake on one, are each refused in one sentence on a term being
 *     destroyed or archived and write nothing, and the same term without
 *     either goes on past the question.
 *
 * Real: `writable.ts`, `write.ts` and everything it loads but the Admin SDK.
 * Faked: `server-only` and the Admin SDK's sentinels and handle
 * (`tests/lib/cascadeStore.mjs`).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { scanModule, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { INTAKE, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INTAKES = join(REPO_ROOT, "src", "lib", "applications", "intakes");
const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
  ]),
});
const writable = await loadTs("lib/applications/intakes/writable.ts");
const write = await loadTs("lib/applications/intakes/write.ts");

// ---------------------------------------------------------------------------
// 1. The tree
// ---------------------------------------------------------------------------

/**
 * A write: a set, update, create or delete on a transaction, a batch or a
 * reference held in a name ending `Ref`, or a batch committed.
 */
const WRITES = /\b(?:tx|txn|transaction|batch|bulk|writer)\.(?:set|update|create|delete)\s*\(|\.commit\s*\(|\b\w*[Rr]ef\.(?:set|update|create|delete)\s*\(/;

/**
 * Every function under `src/lib/applications/intakes/` that writes, keyed
 * `file#function`, and where it asks whether the term takes writes:
 *
 *  - `asks: "in-transaction"`: it calls `termRefusesWrites` inside its
 *    transaction, after it reads the term and before its first write, and
 *    refuses with what it is told;
 *  - `asks: false`, with `why`: it cannot ask, and why that is safe.
 */
const WRITERS = {
  "src/lib/applications/intakes/apply/store.ts#saveIntakeApplication": {
    asks: false,
    why:
      "starts and saves one person's application: it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, so the asking is one function the three applicant writers share",
  },
  "src/lib/applications/intakes/apply/store.ts#sendIntakeApplication": {
    asks: false,
    why:
      "sends one person's application: it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, so the asking is one function the three applicant writers share",
  },
  "src/lib/applications/intakes/apply/store.ts#saveRanking": {
    asks: false,
    why:
      "puts one person's applications in order: it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, so the asking is one function the three applicant writers share",
  },
  "src/lib/applications/intakes/apply/replyStore.ts#recordIntakeReply": {
    asks: false,
    why:
      "records one person's answer to what they were sent, and moves their place on the intake's run (and a draft run on to Applications open when an invitation is taken up, and ends their own seat when they decline the group they were asked to accept): it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, so the asking is the one function the applicant writers share",
  },
  "src/lib/applications/intakes/apply/groupAskStore.ts#recordGroupAsk": {
    asks: false,
    why: "records one person's ask for a different group: one request about their own seat on the intake's run, and, sent from an offer that names a group, their own reply on their application with their seat in the offered group; it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, as the applicant writers do",
  },
  // ADDED (December 2026): the seat a person's own answer to an offer that named a group makes.
  "src/lib/applications/intakes/apply/groupAskStore.ts#writeOfferSeat": {
    asks: false,
    why: "writes the person's own seat in the group their offer named, and that group's count, inside the transaction of their own answer to the offer (their yes, or their ask for a different group sent from it), which has asked through openContext before it reaches here; it writes no term, intake or term's collection",
  },
  "src/lib/applications/intakes/apply/groupAskStore.ts#closeOwnAsk": {
    asks: false,
    why: "closes the person's own open ask inside the transaction of their own answer (an accept of their group, or a decline of the place), which has asked through openContext before it reaches here; it writes only that request",
  },
  "src/lib/applications/intakes/apply/groupAnswerStore.ts#recordGroupAnswer": {
    asks: false,
    why: "records one person accepting the group they were asked to accept: two fields on their own seat on the intake's run, never a term, an intake or one of a term's collections; it still asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, as the applicant writers do",
  },
  "src/lib/applications/intakes/apply/accessRequirements.ts#saveOwnTermAccessRequirements": {
    asks: false,
    why:
      "saves one person's access-requirements answer: it asks through openContext (loadApplyContext, then termRefusesWrites of the term it read), the first call inside its transaction and before any write, so the asking is one function the three applicant writers share",
  },
  "src/lib/applications/intakes/confirmationRecord.ts#recordConfirmationTest": {
    asks: false,
    why:
      "records a decider's test of an intake's confirmation email: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/stageEmail/press.ts#pressStageTest": {
    asks: "in-transaction",
    why: "records a decider's test of an email by stage on its record: the transaction reads the term through openStage and asks termRefusesWrites of it before it writes",
  },
  "src/lib/applications/intakes/stageEmail/press.ts#pressStageSend": {
    asks: "in-transaction",
    why: "plans the send of an email by stage, stamps its record and claims the notice lane's caps: the transaction reads the term through openStage and asks termRefusesWrites of it before it writes",
  },
  "src/lib/applications/intakes/write.ts#addCourseToTerm": {
    asks: "in-transaction",
    why: "adds an intake to a stored term, its run, its side document and copied question sets, all in one transaction",
  },
  "src/lib/applications/intakes/write.ts#updateIntake": {
    asks: "in-transaction",
    why: "configures one intake of a stored term: its dates, places, people in a group, sessions, checked marks, lead, join mode, switch, timeline, taking it off its term, and its run's first day, groups-out day and week plan",
  },
  "src/lib/applications/intakes/write.ts#setIntakeGroupsOut": {
    asks: "in-transaction",
    why: "writes the day an intake's groups go out on its run from the Groups tab, after asking the order of the intake's four days of the term the same transaction read",
  },
  "src/lib/applications/intakes/formWrite.ts#createFormSet": {
    asks: "in-transaction",
    why: "makes a section of a stored term's questions, shared or one intake's, and adds it to the term's order",
  },
  "src/lib/applications/intakes/formWrite.ts#changeFormSet": {
    asks: "in-transaction",
    why: "changes, moves or re-marks one section of a stored term's questions, and may swap two entries of the term's order",
  },
  "src/lib/applications/intakes/formWrite.ts#deleteFormSet": {
    asks: "in-transaction",
    why: "deletes one section of a stored term's questions and takes it out of the term's order",
  },
  "src/lib/applications/intakes/decide/store.ts#changeDecision": {
    asks: "in-transaction",
    why: "chooses, holds or clears one application's decision, or ticks that an interview was held, refused once a final outcome has been sent",
  },
  "src/lib/applications/intakes/decide/sendOne.ts#sendDecision": {
    asks: "in-transaction",
    why: "sends one decision: stamps it, writes the person's own result and hands an accepted person onto the intake's run, together",
  },
  "src/lib/applications/intakes/decide/interview.ts#inviteToInterview": {
    asks: "in-transaction",
    why: "invites one person to interview with a day, a time and a place or a link: decides it, stamps it as sent and writes the person's own result, together",
  },
  "src/lib/applications/intakes/decide/resend.ts#resendDecisionEmail": {
    asks: "in-transaction",
    why: "sends a sent decision's email again: for a place whose email told the person nothing, writes the days and the email it now goes with onto that send's entry and the person's own result before it is sent",
  },
  "src/lib/applications/intakes/decide/reverse.ts#reverseDecision": {
    asks: "in-transaction",
    why: "reverses a sent decision: returns it to unsent, clears the person's own result and gives an accepted person's place on the run back",
  },
  "src/lib/applications/intakes/decide/invite.ts#applyInvitation": {
    asks: false,
    why: "is called only from inside the transactions of inviteToIntake and sendDecision, each of which asks termRefusesWrites of the term it read before this writes the one record it planned, and moves a draft run that plan read on to Applications open",
  },
  "src/lib/applications/intakes/decide/assess.ts#claim": {
    asks: "in-transaction",
    why: "claims one part of an application's assessment for an admin's press, refused once the term takes no writes",
  },
  "src/lib/applications/intakes/decide/assess.ts#store": {
    asks: "in-transaction",
    why: "keeps what Pangram or Claude answered, with who pressed the button, refused once the term takes no writes",
  },
  "src/lib/applications/intakes/decide/assess.ts#release": {
    asks: false,
    why: "lets go a claim whose call failed; it writes only the claim's own marker on the decision record and nothing an applicant or a term reads",
  },
  "src/lib/applications/intakes/decide/handOver.ts#applyHandOver": {
    asks: false,
    why: "is called only from inside sendDecision's transaction, after that transaction has asked termRefusesWrites of the term it read, and writes the one row that transaction planned, with the run's counts and, for a draft run, its move on to Applications open",
  },
  "src/lib/applications/intakes/whenFree/askTestRecord.ts#recordFreeAskTest": {
    asks: false,
    why: "records a decider's test of Ask N people's email: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/whenFree/ask.ts#sendFreeAsks": {
    asks: false,
    why: "gives back a person's claim when their email did not go, and stamps who pressed and when on one that went; it writes no term, intake, setting or application, only the press's own claim in courseNudges",
  },
  "src/lib/applications/intakes/whenFree/ask.ts#claimAsk": {
    asks: false,
    why: "claims one person's ask in courseNudges before their email goes, so a press emails nobody twice and the caps hold; it writes no term, intake, setting or application, only the press's own claim, as an email's marker is written",
  },
  "src/lib/applications/intakes/byHand/add.ts#addOnce": {
    asks: "in-transaction",
    why: "gives somebody a place on an intake by hand: the transaction reads the term and asks termRefusesWrites of that term before it writes the record, the run's row, the seat and an approval",
  },
  "src/lib/applications/intakes/byHand/place.ts#writeHandPlaceIn": {
    asks: false,
    why: "writes a place given by hand inside its caller's transaction, after every read: both callers (the add by hand, and the answer to an offer to co-facilitate) ask termRefusesWrites of the term their transaction read before they call it",
  },
  "src/lib/applications/intakes/byHand/emailTestRecord.ts#recordByHandTest": {
    asks: false,
    why: "records a decider's test of one of the two emails of giving a place by hand: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/byHand/add.ts#stampToldByHand": {
    asks: false,
    why: "stamps one seat told once the email that named its group went, or its mail call threw in a way that may have handed it over (never for a refusal), after the add's own transaction asked the term; it writes no term, intake, setting or application, only that seat's told stamp, as Publish writes one after its email",
  },
  "src/lib/applications/intakes/placing/holdBack.ts#setHeldBack": {
    asks: "in-transaction",
    why: "holds somebody back from placing, or stops, on the intake's settings: the transaction reads the term and the settings and asks termRefusesWrites of that term before it writes",
  },
  "src/lib/applications/intakes/placing/elsewhereTestRecord.ts#recordElsewhereTest": {
    asks: false,
    why: "records a decider's test of the ask about another campus: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/placing/elsewhere.ts#askElsewhere": {
    asks: false,
    why: "gives back the person's claim when their email did not go, and stamps who pressed and when on one that went; it writes no term, intake, setting or application, only the press's own claim in courseNudges",
  },
  "src/lib/applications/intakes/placing/elsewhere.ts#claim": {
    asks: false,
    why: "claims the person's ask about another campus in courseNudges before their email goes, so two presses email them once and the caps hold; it writes no term, intake, setting or application, only the press's own claim, as an email's marker is written",
  },
  "src/lib/applications/intakes/decide/outcomeRecord.ts#recordOutcomeTest": {
    asks: false,
    why: "records a decider's test of one of an intake's outcome emails: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/decide/emailMarker.ts#finishAfterSend": {
    asks: false,
    why: "marks an email that went as gone, then finishes its marker, each write tried twice; it writes only the email's own marker, and a term closing after a send does not unsend the email",
  },
  "src/lib/applications/intakes/decide/emailMarker.ts#claimEmailResult": {
    asks: false,
    why: "claims the marker that makes an email go once, on a decision whose send has already committed; it changes no term or setting and no field of an application anybody reads, only the email's own marker (on the decision, or on an invitation's record, whose reader ignores it)",
  },
  "src/lib/applications/intakes/decide/emailMarker.ts#releaseEmail": {
    asks: false,
    why: "lets the claim on an email go when it did not go, so it can be sent again; it writes only the email's own marker, and a term closing after a send does not unsend anything",
  },
  // ADDED (December 2026): an email whose mail call threw.
  "src/lib/applications/intakes/decide/emailMarker.ts#releaseEmailMayHaveGone": {
    asks: false,
    why: "lets the claim on an email go when its mail call threw, and marks that it may have gone, so it can be sent again with the days it was sent with; it writes only the email's own marker, and a term closing after a send does not unsend anything",
  },
  "src/lib/applications/intakes/decide/emailMarker.ts#finishEmail": {
    asks: false,
    why: "finishes that marker once the email has gone; it changes nothing else, and a term closing after a send does not unsend the email",
  },
  "src/lib/applications/intakes/accountApproval.ts#approveWaiting": {
    asks: false,
    why: "writes one account's role inside the transaction of a writer that has already asked whether the term takes writes (sendDecision, recordIntakeReply); it is handed a snapshot that transaction read and touches no document of the term",
  },
  "src/lib/applications/intakes/review/accessRequirements.ts#openIntakeAccessRequirements": {
    asks: false,
    why: "appends the one log line that records an admin's opening of an answer, in the transaction that reads it; it changes no term, intake, application or answer, and an archived term's answers can still be read by an admin who is recorded doing so",
  },
  "src/lib/applications/intakes/review/letThrough.ts#letKeptBackThrough": {
    asks: "in-transaction",
    why: "clears the mark of an application kept back for a check and stamps the two question locks a send would have stamped, for an admin alone; it asks who the caller is on the intake before the term",
  },
  "src/lib/applications/intakes/review/store.ts#saveMyReview": {
    asks: "in-transaction",
    why: "saves or submits one reviewer's own review of one sent application of an intake, refused once a final decision on it has been sent",
  },
  "src/lib/applications/intakes/review/settingsWrite.ts#setIntakeReviewers": {
    asks: "in-transaction",
    why: "names an intake's reviewers on the term's entry for it and in the term's union, and takes anybody removed out of the intake's batches",
  },
  "src/lib/applications/intakes/review/settingsWrite.ts#changeReviewSettings": {
    asks: "in-transaction",
    why: "changes how an intake's applications are shared between its reviewers: the mode, reviews needed, split evenly, a batch from a filter, or one reviewer's batch",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  // ADDED (December 2026): an ask for a different group, decided.
  "src/lib/applications/intakes/decide/groupAsks.ts#moveHeld": {
    asks: false,
    why: "moves one person to a group they asked for through the staff move's writer, decides their ask and stamps the seat told once its email is: decideGroupAsk asked termRefusesWrites of the term it read before any of this is reached (moveAsAsked only holds the run's press lock around this), and it writes the seat, the two groups' counts, the request and the move's markers, never a term, an intake or one of a term's collections",
  },
  "src/lib/applications/intakes/decide/groupAsks.ts#writeBack": {
    asks: false,
    why: "declines one ask for a different group with the decider's words: decideGroupAsk asked termRefusesWrites of the term it read first, and it writes only the request",
  },
  "src/lib/applications/intakes/decide/groupAsks.ts#testGroupAskEmails": {
    asks: false,
    why: "records a decider's test of the two emails about an ask: inside its transaction it reads the term again and refuses with termRefusesWrites of it before it writes the intake's settings",
  },
  "src/lib/applications/intakes/decide/remind.ts#remindOffer": {
    asks: false,
    why: "claims the offer's chase record before a reminder goes: inside its own transaction, readChaseFacts reads the term first and refuses with termRefusesWrites of it before this writes",
  },
  "src/lib/applications/intakes/decide/remind.ts#deliverReminder": {
    asks: false,
    why: "counts a reminder that went on the offer's chase record, with who and when, or lets its claim go; it writes only that record, and a term closing after an email went does not unsend it",
  },
  // ADDED (December 2026): a reminder's claim given back, once the offer is read again before its email.
  "src/lib/applications/intakes/decide/remind.ts#letClaimGo": {
    asks: false,
    why: "gives a reminder's claim back on the offer's chase record when its email did not go or the offer no longer waits; it deletes only the claim's moment, which lets a press be made again, and writes nothing a closing term guards",
  },
  // ADDED (December 2026): chasing a group answer, on its own record beside the offer's.
  "src/lib/applications/intakes/decide/groupRemind.ts#remindGroupAnswer": {
    asks: "in-transaction",
    why: "claims the record of one person's group email before a reminder goes: inside its own transaction it reads the term first and refuses with termRefusesWrites of it before this writes, and it writes only that record, never the seat",
  },
  "src/lib/applications/intakes/decide/groupRemind.ts#deliver": {
    asks: false,
    why: "counts a reminder of a group answer that went on its record, with who and when, or lets its claim go; it writes only that record, and a term closing after an email went does not unsend it",
  },
  // ADDED (December 2026): "Send me a test" in a group Remind's dialog, recorded on the run's test record.
  "src/lib/applications/intakes/decide/groupRemind.ts#recordReminderTest": {
    asks: false,
    why: "records a test of a group reminder that reached its sender, by merge on the run's Send groups test record (the group email's words, with its kind and run, and who sent the test and when: the presser's own account id, never the person reminded); it runs only after testGroupReminder's transaction read the term and refused with termRefusesWrites of it",
  },
  "src/lib/applications/intakes/decide/groupRemind.ts#letClaimGo": {
    asks: false,
    why: "gives a group reminder's claim back on its record when its email did not go or the person no longer waits; it deletes only the claim's moment, which lets a press be made again, and writes nothing a closing term guards",
  },
  // ADDED (December 2026): a chase of an offer that names a group keeps the group as it said it.
  "src/lib/applications/intakes/decide/offerGroup.ts#keepGroupOnSend": {
    asks: false,
    why: "keeps the group a chase of an offer said on the decision's send entry, inside the chase's own transaction (Remind, Give more time), where readChaseFacts read the term first and refused with termRefusesWrites of it before this writes",
  },
  "src/lib/applications/intakes/decide/moreTime.ts#giveMoreTime": {
    asks: false,
    why: "moves the day an offer asks to be answered by on the person's own result, with who and when, and keeps it on the chase record: inside its own transaction, readChaseFacts reads the term first and refuses with termRefusesWrites of it before this writes",
  },
  "src/lib/applications/intakes/decide/withdraw.ts#withdrawOffer": {
    asks: false,
    why: "withdraws an offer nobody answered: a further send on the decision, a withdrawn result and the run's row closed, together; inside its own transaction, readChaseFacts reads the term first and refuses with termRefusesWrites of it before this writes",
  },
  "src/lib/applications/intakes/write.ts#createPerCourseTerm": {
    asks: false,
    why:
      "makes a NEW term: there is no stored term to ask, and it writes with create, which refuses an id already " +
      "stored, so it can never write over a term being destroyed",
  },
  "src/lib/applications/intakes/byHand/facilitatorTest.ts#recordFacilitatorTest": {
    asks: false,
    why: "records a decider's test of the email to somebody added as a facilitator by hand: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/byHand/invitationTest.ts#recordInvitationTest": {
    asks: false,
    why: "records a decider's test of the invitation to facilitate: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
  "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts#recordDecisionTest": {
    asks: false,
    why: "records a decider's test of an email a decision on an application to facilitate sends: its read of the term asks termRefusesWrites of the term it read, inside the same transaction, and the writer refuses with the answer before it writes",
  },
};

function writers() {
  const found = new Map();
  for (const file of walkSource(INTAKES)) {
    const scanned = scanModule(file);
    for (const fn of scanned.functions.values()) {
      const body = stripSource(fn.body);
      if (WRITES.test(body)) found.set(`${rel(file)}#${fn.name}`, { fn, body });
    }
  }
  return found;
}

describe("1. every writer under intakes/ asks, or says why it cannot", () => {
  const found = writers();

  test("the list is the tree, both ways", () => {
    assert.ok(found.size >= 6, `only ${found.size} writer(s) found: the scan has stopped seeing them`);
    assert.deepEqual(
      [...found.keys()].sort(),
      Object.keys(WRITERS).sort(),
      "a function under src/lib/applications/intakes/ writes and is not listed in WRITERS, or a listed one no " +
        "longer writes. A writer of a term, an intake or one of a term's collections asks termRefusesWrites " +
        "inside the transaction that writes, of the term that transaction read.",
    );
    for (const [key, entry] of Object.entries(WRITERS)) {
      assert.ok(entry.why.length > 40, `${key} needs its reason`);
      if (entry.asks === false) {
        assert.ok(!/\btermRefusesWrites\s*\(/.test(found.get(key).body), `${key} says it cannot ask, and asks`);
      }
    }
  });

  test("each that asks does so inside its transaction, after reading the term and before its first write", () => {
    for (const [key, entry] of Object.entries(WRITERS)) {
      if (entry.asks !== "in-transaction") continue;
      const { body } = found.get(key);
      const transaction = body.search(/\.runTransaction\s*\(/);
      const asked = body.search(/\btermRefusesWrites\s*\(/);
      const read = body.indexOf("tx.get(", transaction);
      const written = body.slice(transaction).search(WRITES);
      assert.ok(transaction !== -1, `${key} has no transaction`);
      assert.ok(asked > transaction, `${key} asks before its transaction, so the answer is not of what it writes on`);
      assert.ok(read !== -1 && read < asked, `${key} asks before it has read the term`);
      assert.ok(written !== -1 && transaction + written > asked, `${key} writes before it asks`);
      assert.match(
        body.slice(asked, asked + 200),
        /termRefusesWrites\s*\(\s*stored\s*\)\s*;\s*if\s*\(\s*closed\s*\)\s*return\s+refuse\(\s*409\s*,\s*closed\s*\)/,
        `${key} asks and does not refuse with the answer`,
      );
    }
  });

  test("the scan sees each shape of write, and not a read", () => {
    for (const code of ["tx.set(ref, {})", "batch.delete(ref)", "await batch.commit()", "termRef.update({})", "tx.create(a, b)"]) {
      assert.ok(WRITES.test(code), code);
    }
    for (const code of ["tx.get(ref)", "seen.delete(id)", "ids.add(x)", "db.collection(x).doc(y).get()"]) {
      assert.ok(!WRITES.test(code), code);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The question
// ---------------------------------------------------------------------------

describe("2. whether a stored term takes writes", () => {
  test("being destroyed or archived refuses, in one sentence each, and it fails closed", () => {
    const { termRefusesWrites, TERM_BEING_DESTROYED, TERM_ARCHIVED } = writable;
    assert.equal(termRefusesWrites({ destroying: true }), TERM_BEING_DESTROYED);
    assert.equal(termRefusesWrites({ destroying: true, archived: true }), TERM_BEING_DESTROYED);
    assert.equal(termRefusesWrites({ archived: true }), TERM_ARCHIVED);
    // Anything stored that is not absent, null or false reads as set.
    assert.equal(termRefusesWrites({ destroying: "yes" }), TERM_BEING_DESTROYED);
    assert.equal(termRefusesWrites({ archived: 1 }), TERM_ARCHIVED);
    for (const open of [{}, { destroying: false, archived: false }, { destroying: null }, undefined, null, "x", []]) {
      assert.equal(termRefusesWrites(open), null, JSON.stringify(open));
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The writer, executed
// ---------------------------------------------------------------------------

const ADMIN = {
  uid: "zach",
  email: "zach@example.com",
  role: "admin",
  suRecognised: false,
  displayName: "Zach Levin",
  permissions: {},
};

describe("3. adding a course to a term being destroyed or archived", () => {
  for (const [marker, sentence] of [
    [{ destroying: true, destroyAuditId: "audit1" }, writable.TERM_BEING_DESTROYED],
    [{ archived: true }, writable.TERM_ARCHIVED],
  ]) {
    test(`is refused, writing nothing: ${JSON.stringify(marker)}`, async () => {
      const seeded = { [`admissionRounds/${TERM}`]: termDoc(marker) };
      const db = makeCascadeDb(seeded);
      const result = await write.addCourseToTerm(db, ADMIN, TERM, { courseId: "agi-strategy__c0urse01", startFromLastIntake: false });
      assert.deepEqual(result, { ok: false, status: 409, error: sentence });
      assert.deepEqual(db.paths(), [`admissionRounds/${TERM}`], "nothing was written beside the term");
      assert.deepEqual(db.read(`admissionRounds/${TERM}`), seeded[`admissionRounds/${TERM}`], "and the term is as it was");
    });
  }

  test("the control: the same term with neither goes on past the question", async () => {
    const db = makeCascadeDb({ [`admissionRounds/${TERM}`]: termDoc({ destroying: false }) });
    const result = await write.addCourseToTerm(db, ADMIN, TERM, { courseId: "not-a-course-here", startFromLastIntake: false });
    // The course is not on the site: a refusal from after the question, so the question let it by.
    assert.deepEqual(result, { ok: false, status: 404, error: write.NO_COURSE });
  });
});

describe("3b. configuring an intake of a term being destroyed or archived", () => {
  for (const [marker, sentence] of [
    [{ destroying: true, destroyAuditId: "audit1" }, writable.TERM_BEING_DESTROYED],
    [{ archived: true }, writable.TERM_ARCHIVED],
  ]) {
    test(`is refused, writing nothing: ${JSON.stringify(marker)}`, async () => {
      const seeded = { [`admissionRounds/${TERM}`]: termDoc(marker) };
      const db = makeCascadeDb(seeded);
      const result = await write.updateIntake(db, ADMIN, TERM, INTAKE, { places: 30 });
      assert.deepEqual(result, { ok: false, status: 409, error: sentence });
      assert.deepEqual(db.paths(), [`admissionRounds/${TERM}`], "nothing was written beside the term");
      assert.deepEqual(db.read(`admissionRounds/${TERM}`), seeded[`admissionRounds/${TERM}`], "and the term is as it was");
    });
  }

  test("the control: the same term with neither takes the change", async () => {
    const db = makeCascadeDb({ [`admissionRounds/${TERM}`]: termDoc({ destroying: false }) });
    const result = await write.updateIntake(db, ADMIN, TERM, INTAKE, { places: 30 });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(db.read(`admissionRounds/${TERM}`).programmes[INTAKE].places, 30);
  });

  test("an intake id that could not be one is refused as no intake, never thrown on", async () => {
    const db = makeCascadeDb({ [`admissionRounds/${TERM}`]: termDoc() });
    for (const bad of ["a__b", "_leading", "a.b"]) {
      assert.deepEqual(await write.updateIntake(db, ADMIN, TERM, bad, { places: 30 }), {
        ok: false,
        status: 404,
        error: write.NO_INTAKE,
      });
    }
  });
});
