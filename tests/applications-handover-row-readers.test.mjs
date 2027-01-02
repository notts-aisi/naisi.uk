/**
 * Every reader of a course run's own applications list says what it does
 * about a row the application form put there.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * `courseApplications` is the course system's own list of who may be placed
 * on a run. It was built for people who applied to a run itself, and the
 * people a run names (its admissions reviewers and its track leads) read
 * those rows. An admin's hand-over now writes rows there for people who
 * applied on the term's application form (`fromForm`), where who may read an
 * application is decided programme by programme. Being named on a run gives
 * nobody that right.
 *
 * So A ROW FROM THE FORM IS SERVED TO AN ADMIN AND TO THE LEAD OF THE
 * PROGRAMME THAT NAMES THE RUN (the rows that programme's hand-over wrote),
 * on every staff route that reads or acts on rows, and to nobody else. One
 * function says it (`rowIsServedTo` in
 * `src/lib/firestore/courseApplications.ts`), and a route that forgot to ask
 * would hand a track lead the name of everybody a programme accepted.
 *
 * ## How it is held
 *
 * THE TREE. Every file under `src` that addresses the collection is listed
 * below with what it does about such a row, and each entry's claim is read
 * out of the source. A new reader fails this file until somebody decides. A
 * staff reader has to ask `rowIsServedTo` as many times as it reads rows, and
 * each time with the caller's whole standing on the run, worked out by
 * `runStaffingOf` (`src/lib/courses/runStaffing.ts`): whether they are an
 * admin, and the programme they lead that names the run.
 *
 * WHAT THE ROUTES THEN DO is executed in
 * `tests/applications-handover-board.test.mjs`, as an admin, a track lead and
 * the run's reviewer, and in `tests/course-hub-lead-rows.test.mjs` as the
 * lead of the programme that names the run, on every one of the staff routes
 * listed here.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const posix = (path) => path.split(sep).join("/");
const inSrc = (file) => posix(relative(SRC, file));

/** A file's code with its comments gone and its strings kept. */
const codeOf = (file) => stripSource(readFileSync(file, "utf8"), { keepStrings: true });

/**
 * A file ADDRESSES the collection when its code hands the name to a database
 * call, on the server or in a browser, or uses the one constant that holds
 * the name. A file that only says the word (the pause switch that shares it,
 * a label) addresses nothing and is not a reader.
 */
const ADDRESSES =
  /\.collection\(\s*["'`]courseApplications["'`]\s*\)|\b(?:collection|doc)\(\s*[^,()]+(?:\([^()]*\))?\s*,\s*["'`]courseApplications["'`]|\bRUN_APPLICATIONS_COLLECTION\b|\bbyRunId\(\s*["'`]courseApplications["'`]\s*\)|\[\s*["'`]courseApplications["'`]\s*,/;

/**
 * What each reader does about a row from the form.
 *
 *  - `staff`: it reads or acts on rows for the people a run names, so it asks
 *    `rowIsServedTo` before each, with the standing `runStaffingOf` worked
 *    out for the caller. `asks` is how many times.
 *  - `own`: it reads the caller's own row and nobody else's. `proof` is the
 *    text that makes that true.
 *  - `admin`: every caller is an admin before a row is read. `proof` is the
 *    gate.
 *  - `no-content`: it reads no row's content for anybody: it counts, deletes
 *    or takes one field that a row from the form does not carry.
 */
const READERS = {
  "app/api/courses/runs/[runId]/allocation/route.ts": {
    kind: "staff",
    asks: 1,
    why: "the allocation board's list of accepted people, for an admin, the run's track leads or the lead of the programme that names it",
  },
  "app/api/courses/runs/[runId]/allocate/route.ts": {
    kind: "staff",
    asks: 2,
    why:
      "a placement reads each person's row to see that they were accepted, and answers by uid; for a seat " +
      "that has left and is put back, it reads where the row came from (fromForm) to give that place on the " +
      "form back to them, only once the row is served to the caller. The preview asks the same before it answers " +
      "a move made mid-term with its week; a row not served to the caller is answered as a move with nothing to say",
  },
  "app/api/courses/runs/[runId]/allocation/publish/route.ts": {
    kind: "staff",
    asks: 1,
    why: "Publish lists accepted people, names the unplaced in a refusal and emails the rest, and is held for a caller the run holds a row they are not served",
  },
  "app/api/courses/runs/[runId]/allocation/publish/test/route.ts": {
    kind: "staff",
    asks: 1,
    why: "\"Send a test to me\" reads the run's accepted people to write the first person's real email, for an admin, the run's track leads or the lead of the programme that names it",
  },
  "app/api/courses/runs/[runId]/allocation/publish/preview/route.ts": {
    kind: "staff",
    asks: 1,
    why:
      "Publish's own page reads the run's accepted people to show who a press emails and the first email of each " +
      "kind, for the same callers as Publish: an admin, the run's track leads or the lead of the programme that names it",
  },
  "lib/courses/placementNotes/section.ts": {
    kind: "staff",
    asks: 1,
    why:
      "Outside the times they gave, on Publish's own page, reads the run's accepted people exactly as Publish does, to " +
      "list who a press waits for a note for, for an admin or the lead of the programme that names the run",
  },
  "lib/courses/getReady/read.ts": {
    kind: "staff",
    asks: 1,
    why:
      "the Overview's Get ready for week 1 and Publish's readiness check read the run's accepted people as the board " +
      "serves them, to count who is in a group and name who Publish waits for, for the programme's lead and admins",
  },
  "app/api/courses/runs/[runId]/applications/route.ts": {
    kind: "staff",
    asks: 1,
    why: "the run's own queue, for an admin, its admissions reviewers, its track leads and the lead of the programme that names it",
  },
  "app/api/courses/runs/[runId]/applications/[uid]/decide/route.ts": {
    kind: "staff",
    asks: 1,
    why: "decides one row, for an admin or the run's admissions reviewers",
  },
  "app/api/courses/runs/[runId]/applications/[uid]/notes/route.ts": {
    kind: "staff",
    asks: 1,
    why: "writes a reviewer's notes onto one row, for an admin or the run's admissions reviewers",
  },
  "app/api/courses/groups/[groupId]/facilitators/route.ts": {
    kind: "staff",
    asks: 1,
    why:
      "staffing a group by hand reads the row of each person it adds, to place a facilitator who holds a place in " +
      "the group they facilitate, for an admin, the run's track leads or the lead of the programme that names it. " +
      "A row the caller is not served saves nothing, in a sentence that says only who may staff that person",
  },
  "app/api/courses/me/route.ts": {
    kind: "own",
    proof: ['.where("uid", "==", actor.uid)', "if (app.fromForm !== null) continue;"],
    why: "the caller's own rows, for their own member area. A row from the form is passed over there before its status is read: it is announced as nothing",
  },
  "app/api/courses/runs/[runId]/apply/route.ts": {
    kind: "own",
    proof: ["courseApplicationId(runId, user.uid)"],
    why: "the caller's own application to a run, at the one id that is theirs",
  },
  "app/api/courses/runs/[runId]/applications/mine/route.ts": {
    kind: "own",
    proof: ["courseApplicationId(runId, user.uid)", "row.uid === user.uid", "projectCourseApplicationForOwner(row)"],
    why:
      "the caller's own application to a run, for the run's own apply form, at the one id that is theirs and only when " +
      "the stored uid is theirs too; what it sends is the projection's five keys. The apply page draws no form for a " +
      "run the application form places people on (tests/applications-handover-older-way-in.test.mjs)",
  },
  "lib/courses/leaving.ts": {
    kind: "own",
    proof: ["courseApplicationId(run.id, uid)", "row.uid !== uid"],
    why:
      "where one person's seat on a run came from: their own row, at the one id that is theirs, read for where it " +
      "came from (fromForm) and nothing else, and nothing of it handed back. Asked for the caller by the leave route " +
      "and the two pages that offer the way out, and for the person whose seat Remove takes off, behind Remove's own " +
      "gate, so their place on the form goes back as leaving gives it",
  },
  "lib/applications/intakes/apply/ownPlace.ts": {
    kind: "own",
    proof: ['db.collection("courseApplications").doc(courseApplicationId(course.runId, uid))', "row.uid === uid && row.runId === course.runId"],
    why:
      "whether a person holds a place on a course of a per-course term, for a survey's card on their own pages: " +
      "their own row on the run's list, at the one id that is theirs, read only for whether it is accepted when nothing " +
      "was sent on their own application, and nothing of it handed back but a yes or a no",
  },
  "lib/courses/facilitatorAsks/answer.ts": {
    kind: "own",
    proof: ["courseApplicationId(ask.runId, actor.uid)", "listedRow.uid === actor.uid"],
    why:
      "the yes of the person asked to facilitate reads their own row on the run's list, at the one id that is " +
      "theirs, only to see whether they are accepted, so a facilitator who holds a place is placed in the group " +
      "they facilitate. Nothing of it is handed back",
  },
  "features/courses/useMyApplication.ts": {
    kind: "own",
    proof: ["courseApplicationId(runId, uid)", "application?.uid === uid"],
    why: "the signed-in member's own row, read from the browser under the rule that allows an own row. Only the run's own apply form mounts it, and the apply page draws no form for a run the application form places people on (tests/applications-handover-older-way-in.test.mjs)",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/reinstate/route.ts": {
    kind: "staff",
    asks: 1,
    why:
      "putting somebody back on an open run, for an admin, the run's track leads or the lead of the programme that " +
      "names it, reads the person's row first and answers a row it does not serve the caller as a uid with no place, " +
      "as Remove does, before their seat is read",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": {
    kind: "staff",
    asks: 1,
    why:
      "Remove, for an admin, the run's track leads or the lead of the programme that names it, reads the person's row " +
      "first and answers a row it does not serve the caller as a uid with no place, before the preview lists their " +
      "visits or the press emails a host. After the removal it takes the address off the row to drop a mailing-list " +
      "entry when the account has gone; a row from the form carries no address. Where the seat's place came from, to " +
      "give it back on the form, is leaving's own answer (lib/courses/leaving.ts, listed there)",
  },
  "lib/applications/arrange/load.ts": {
    kind: "staff",
    asks: 1,
    why:
      "what an arrangement of a programme's people is worked out from (Suggest groups, and Circles' arranging) reads " +
      "the run's own list and keeps only the rows served to the caller: every row for an admin, and for the " +
      "programme's lead the rows the board serves them, so a lead's suggestion is made from nobody else",
  },
  "lib/applications/intakes/everybody/load.ts": {
    kind: "staff",
    asks: 1,
    why:
      "everybody on an intake, and the hub's answer of who holds a place there, for an admin and the intake's lead " +
      "alone: it reads the run's rows for who the run has accepted with no application on file, and keeps only the " +
      "rows served to the caller, every row for an admin and for the lead the rows their intake's hand-over wrote " +
      "and those made by hand; of each it takes the person and the status, and nothing else of the row is handed on",
  },
  // ADDED (December 2026), with Add somebody's found cards.
  "lib/applications/intakes/byHand/find.ts": {
    kind: "staff",
    asks: 1,
    why:
      "finding an account for Add somebody, for an admin or the intake's lead alone (asked by the route first): each found " +
      "person's row on the intake's run, read by id and kept only where it is served to the caller, only to say " +
      "\"Already on this course.\" when it is an accepted place; nothing else of the row is handed back",
  },
  "lib/firestore/accountDeletion.ts": {
    kind: "no-content",
    proof: ['["courseApplications", "courseApplicationsDeleted"]'],
    why: "deletes every row of an account that is being deleted, wherever the row came from",
  },
  "lib/firestore/courseDeletion.ts": {
    kind: "no-content",
    proof: ['byRunId("courseApplications")'],
    why: "counts and deletes a run's rows when the run is destroyed, wherever they came from",
  },
  "lib/courses/weekPlanEdit/kept.ts": {
    kind: "no-content",
    proof: ['count(["courseApplications", "runId"])'],
    why: "the week plan's check counts a run's rows, for whether anybody is on the run, and reads none of them",
  },
  "lib/applications/handover/run.ts": {
    kind: "admin",
    proof: ["if (!canRunTerm(actor)) return refuse(403, NOT_AN_ADMIN);"],
    why:
      "the writer of a programme's run reads the run's rows to see that it has none of its own, and that nobody has " +
      "been handed over; and hasRunRow answers whether one person has a row, reading none of it, for the second place " +
      "(lib/applications/intake/secondPlace.ts), which asks canRunTerm before it is called",
  },
  "lib/applications/handover/handOver.ts": {
    kind: "admin",
    proof: ["if (!canRunTerm(actor)) return { ok: false, status: 403, error: ONLY_AN_ADMIN_HANDS_OVER };"],
    why: "the hand-over itself: it creates the rows, and reads only whether each is already there",
  },
  "lib/applications/intakes/decide/handOver.ts": {
    kind: "own",
    proof: ["courseApplicationId(runId, uid)", "stored.uid === uid"],
    why:
      "the per-course hand-over of one accepted person, inside a decider's send: it reads that one person's row at the " +
      "one id that is theirs, for its status, its uid and where it came from (fromForm), to see whether it is already " +
      "a place or is their own closed row from this intake, which a new acceptance reopens. Nothing of it is handed back",
  },
  "lib/applications/intakes/decide/reverse.ts": {
    kind: "admin",
    proof: ["if (!canReverseSentDecision(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);"],
    why:
      "an admin's reversal of a sent decision reads the one person's row to see that it is the one their send made " +
      "(its status and where it came from, nothing else) before it gives that place back",
  },
  // ADDED (December 2026): an offer nobody answered, withdrawn.
  "lib/applications/intakes/decide/withdraw.ts": {
    kind: "own",
    proof: ["db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, uid))", "stored.uid === uid"],
    why:
      "a decider's withdrawal of an offer the person never answered reads that one person's row at the one id that is " +
      "theirs, for its status, its uid and where it came from, to close it only when it is still their accepted place " +
      "from this intake; nothing of it is handed back",
  },
  "lib/applications/handover/onAcceptance.ts": {
    kind: "own",
    proof: ["db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, uid))"],
    why:
      "the hand-over that follows an accepted invitation: the reply route hands it the caller's own " +
      "uid, and it asks only whether that one row exists before it makes it",
  },
  "lib/applications/intakes/apply/ownOutcome.ts": {
    kind: "own",
    proof: ['db.collection("courseApplications").doc(courseApplicationId(runId, application.uid))'],
    why:
      "what the person's own application page says once they have answered \"I can't make it\": it reads the one row that is " +
      "theirs, at the id built from their own uid, only for whether it is closed, so the card says a place went back " +
      "only when one did; it shows nothing else of the row",
  },
  "lib/applications/intakes/apply/freePage.ts": {
    kind: "own",
    proof: ['db.collection("courseApplications").doc(courseApplicationId(runId, uid))', "row.uid === uid"],
    why:
      "the page that asks a person with a place whether their week is still right: it reads the one row that is theirs, " +
      "at the id built from the session's own uid, only for whether it is an accepted place on this intake's run, " +
      "for somebody no offer or invitation gave one; it shows nothing of the row",
  },
  "lib/courses/placeNoGroup/door.ts": {
    kind: "own",
    proof: ['db.collection("courseApplications").doc(courseApplicationId(runId, uid))', "row.uid === uid"],
    why:
      "the door for somebody with a place and no group yet on an intake's run: it reads the one row that is theirs, at " +
      "the id built from the session's own uid, only for whether it is an accepted place on this intake's run, for " +
      "somebody no offer or invitation gave one, as the page that asks when they are free does; it shows nothing of the row",
  },
  "lib/applications/intakes/apply/replyStore.ts": {
    kind: "own",
    proof: ["db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, user.uid))"],
    why:
      "a person's answer to what they were sent, for an intake of a per-course term: it addresses the one row that is " +
      "theirs, by the session's own uid, to close it when they give the place back and to make it when they accept an " +
      "invitation, and reads nothing of anybody else's",
  },
  // ADDED (December 2026): the seat a person's own answer to an offer that named a group makes.
  "lib/applications/intakes/apply/groupAskStore.ts": {
    kind: "own",
    proof: ["db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(at.runId, at.uid))", "row.uid === at.uid"],
    why:
      "a person's own answer to an offer that named a group (their yes, or their ask for a different group sent from " +
      "it): it reads the one row that is theirs, at the id built from the session's own uid, only for whether it is " +
      "their accepted place on this intake's run before it seats them; it shows nothing of the row",
  },
  "lib/applications/handover/load.ts": {
    kind: "admin",
    proof: ['if (!canRunTerm(actor)) return { status: "not-admin" };'],
    why: "the panel beside the hand-over compares who holds a place with the run's rows",
  },
};

const KINDS = ["staff", "own", "admin", "no-content"];
const SERVED = /\browIsServedTo\s*\(/g;

describe("every reader of a run's own applications list says what it does about a row from the form", () => {
  const files = [...walkSource(SRC)];
  const readers = files.filter((file) => ADDRESSES.test(codeOf(file))).map(inSrc).sort();

  test("the scan is reading: it finds the readers this file knows by name", () => {
    assert.ok(readers.length >= 12, `only ${readers.length} readers were found`);
    for (const known of [
      "app/api/courses/runs/[runId]/allocation/route.ts",
      "features/courses/useMyApplication.ts",
      "lib/firestore/courseDeletion.ts",
      "lib/applications/handover/handOver.ts",
    ]) {
      assert.ok(readers.includes(known), `${known} addresses the collection and the scan did not see it`);
    }
  });

  test("each one is listed, and every entry is a file that still reads the list", () => {
    assert.deepEqual(
      readers.filter((file) => !Object.hasOwn(READERS, file)),
      [],
      "These read a run's own applications list and are not in READERS. A row an admin's " +
        "hand-over wrote is an admin's to read: decide what each does about one, and list it.",
    );
    assert.deepEqual(Object.keys(READERS).filter((file) => !readers.includes(file)), []);
  });

  for (const [file, entry] of Object.entries(READERS)) {
    test(`${file} does what its entry says`, () => {
      assert.ok(KINDS.includes(entry.kind), `\`${entry.kind}\` is not a kind`);
      assert.ok(typeof entry.why === "string" && entry.why.length >= 40, "a reason is missing or too short to be one");
      const code = codeOf(join(SRC, ...file.split("/")));
      const asked = [...code.matchAll(SERVED)].length;
      if (entry.kind === "staff") {
        assert.ok(Number.isInteger(entry.asks) && entry.asks > 0, "says how many times it asks");
        assert.equal(
          asked,
          entry.asks,
          "It does not ask rowIsServedTo the number of times its entry says. A staff route " +
            "that reads a row without asking hands a row from the form to whoever the run names.",
        );
        assert.match(
          code,
          /import\s*\{[^}]*\browIsServedTo\b[^}]*\}\s*from\s*"@\/lib\/firestore\/courseApplications"/,
          "it asks a question of its own instead of the collection's rowIsServedTo",
        );
        // Who is asking is the caller's own standing on the run, worked out
        // once in the route by the one function that knows it: whether they
        // are an admin, and the programme they lead that names the run.
        assert.equal(
          [...code.matchAll(/\browIsServedTo\s*\([\s\S]{0,160}?,\s*staffing\s*\)/g)].length,
          entry.asks,
          "each time it asks, it has to ask with the caller's own standing on the run",
        );
        assert.match(
          code,
          /const staffing = await runStaffingOf\(db, actor, /,
          "the standing it asks with is the caller's, from runStaffingOf",
        );
        assert.equal(
          [...code.matchAll(/\bconst staffing\b/g)].length,
          1,
          "the standing is worked out once, and is the only thing called that",
        );
        assert.match(
          code,
          /import\s*\{[^}]*\brunStaffingOf\b[^}]*\}\s*from\s*"@\/lib\/courses\/runStaffing"/,
          "it takes runStaffingOf from the one module that answers it",
        );
      } else {
        assert.equal(asked, 0, "it is not listed as a staff reader, and it asks who a row is served to");
        assert.ok(Array.isArray(entry.proof) && entry.proof.length > 0, "names what the file has to contain");
        for (const literal of entry.proof) {
          assert.ok(code.includes(literal), `its reason is about \`${literal}\`, which the file no longer contains`);
        }
      }
    });
  }

  test("nothing asks who a row is served to without being a reader of the list", () => {
    const asking = files
      .filter((file) => [...codeOf(file).matchAll(SERVED)].length > 0)
      .map(inSrc)
      .filter((file) => file !== "lib/firestore/courseApplications.ts")
      .sort();
    assert.deepEqual(
      asking,
      Object.entries(READERS)
        .filter(([, entry]) => entry.kind === "staff")
        .map(([file]) => file)
        .sort(),
    );
  });

  test("the rule is one function: a row from the form to an admin, and to the lead of the programme it came from", () => {
    const code = codeOf(join(SRC, "lib", "firestore", "courseApplications.ts"));
    assert.match(code, /export function rowIsServedTo\(/);
    // Its whole body. The lead's programme has to be the row's own, both ids.
    assert.match(
      code,
      /if \(row\.fromForm === null \|\| viewer\.isAdmin\) return true;\s*const lead = viewer\.leadOf;\s*return \(\s*lead !== null &&\s*row\.fromForm\.roundId === lead\.roundId &&\s*row\.fromForm\.programmeId === lead\.programmeId\s*\);\s*\}/,
    );
    // And the programme the lead leads is worked out in one place, from the
    // form, at the moment of asking (`programmeLedBy`), never stored.
    const staffing = codeOf(join(SRC, "lib", "courses", "runStaffing.ts"));
    assert.match(staffing, /leadOf: isAdmin \? null : await programmeLedBy\(db, actor, run\.id\),/);
  });
});
