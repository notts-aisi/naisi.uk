/**
 * WHO SEES WHAT ON AN INTAKE, every row of the table, as every kind of
 * account.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * `src/lib/applications/intakes/access.ts` holds the only predicates a staff
 * route for an intake of a per-course term uses. Each row of the table in its
 * comment is executed here for every kind of account, cell by cell, with the
 * answer written out, so a predicate that drifts from the table fails naming
 * the row and the account:
 *
 *  - signed out, a member, and an admin's view-as session of a member;
 *  - a reviewer in the batch the application is in, a reviewer in another
 *    batch, and that first reviewer after losing standing;
 *  - the intake's lead, that lead after losing standing, and the lead of
 *    another intake on the same term;
 *  - an admin;
 *  - and each signed-in one of them as the applicant, where every staff
 *    predicate refuses and only their own application is theirs.
 *
 * An admin-only test proves nothing, because an admin takes its own branch of
 * every check, so every row is held to having at least one account allowed
 * and one refused.
 *
 * BATCHES FAIL CLOSED. The review settings are built by the real normaliser
 * from what could be stored, so what a reviewer reads is decided from what a
 * route would hand the predicate: a reviewer reads everything only when
 * "everyone" is stored, and otherwise only what a batch names them for. A
 * missing settings document, a mode that is not one of the two or none, a
 * `batches` that is not a list and a batch whose id cannot be read each give
 * reviewers nothing, and switched to batches with none made gives them
 * nothing too.
 *
 * Then the two predicates that take no application: every file that imports
 * them is listed, both ways, because a route gated on them alone skips the
 * own-application refusal; and the helper such a route passes its list
 * through, for an admin and a lead who applied.
 *
 * Real: `access.ts`, the settings normaliser, `isNamedWithStanding` and the
 * bars behind it. Faked: `server-only`. Nothing is read: the predicates are
 * pure.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const access = await loadTs("lib/applications/intakes/access.ts");
const { normaliseIntakeSettings } = await loadTs("lib/applications/intakes/normalise.ts");

const PERMISSIONS = {
  draftNewsletter: false,
  approveNewsletter: false,
  draftEvent: false,
  approveEvent: false,
  draftCourse: false,
  approveCourse: false,
  manageMembership: false,
  circulateWorksheet: false,
};

const person = (uid, role, suRecognised) => ({
  uid,
  email: `${uid}@example.com`,
  role,
  suRecognised,
  displayName: uid,
  permissions: PERMISSIONS,
});

const TERM = "spring-2027__t3rm0001";
const INTAKE = "agi-strategy-sp27";

/**
 * Everybody, in the order the failure message reads best. `rinFallen` and
 * `leadFallen` are the same people as `rin` and `lead`, named where they were
 * named, after the committee took their SU recognition away; `viewAs` is an
 * admin's view-as session, which is the member's own.
 */
const WHO = {
  anon: null,
  member: person("mo", "member", false),
  viewAs: person("mo", "member", false),
  rin: person("rin", "committee", true),
  rout: person("rout", "committee", true),
  rinFallen: person("rin", "committee", false),
  lead: person("lead", "committee", true),
  leadFallen: person("lead", "member", false),
  otherLead: person("olivia", "committee", true),
  admin: person("ada", "admin", false),
};
const ORDER = Object.keys(WHO);

/** The intake: its lead, its two reviewers. */
const THE_INTAKE = { termId: TERM, intakeId: INTAKE, leadUid: "lead", reviewerUids: ["rin", "rout"] };
/** Another intake on the same term, led by Olivia, with no reviewers. */
const OTHER_INTAKE = { termId: TERM, intakeId: "alignment-sp27", leadUid: "olivia", reviewerUids: [] };

const A_IN = { termId: TERM, intakeId: INTAKE, uid: "amara" };
const A_OUT = { termId: TERM, intakeId: INTAKE, uid: "dev" };

/** Review settings as the real normaliser reads them from what is stored. */
const settings = (stored) => normaliseIntakeSettings(`${TERM}__${INTAKE}`, stored);

/** Two batches: Rin reads Amara's, Rout reads Dev's. */
const TWO_BATCHES = [
  { id: "first", label: "First batch", reviewerUids: ["rin"], applicantUids: ["amara"] },
  { id: "second", label: "Second batch", reviewerUids: ["rout"], applicantUids: ["dev"] },
];
const BATCHED = settings({ reviewMode: "batches", batches: TWO_BATCHES });
const EVERYONE = settings({ reviewMode: "everyone", batches: [] });
const STORED_BUT_OFF = settings({ reviewMode: "everyone", batches: TWO_BATCHES });
const SWITCHED_ON_NONE_MADE = settings({ reviewMode: "batches", batches: [] });
const NO_MODE = settings({ batches: [] });
const ODD_MODE = settings({ reviewMode: "all", batches: [] });
const ODD_MODE_WITH_BATCHES = settings({ reviewMode: "all", batches: TWO_BATCHES });
const NOT_A_LIST = settings({ reviewMode: "batches", batches: { first: TWO_BATCHES[0] } });
const BAD_BATCH_ID = settings({ reviewMode: "batches", batches: [{ ...TWO_BATCHES[0], id: "a.b" }] });
const MISSING = null;

/** `Y` allowed, `-` refused, one character per account in `ORDER`. */
function expect(row) {
  const cells = row.replace(/ /g, "");
  assert.equal(cells.length, ORDER.length, `a row of ${ORDER.length} cells: ${row}`);
  return Object.fromEntries(ORDER.map((who, i) => [who, cells[i] === "Y"]));
}

/** Deciders read it, and no reviewer does. */
const DECIDERS_ONLY = "-    -      -      -   -    -         Y    -          -         Y";

//                         anon member viewAs rin rout rinFallen lead leadFallen otherLead admin
const ROWS = [
  {
    row: "Applications in their batch: the application in Rin's batch",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, BATCHED, A_IN),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: the application in Rout's batch",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, BATCHED, A_OUT),
    cells: "              -    -      -      -   Y    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: all of them when 'everyone' is stored",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, EVERYONE, A_IN),
    cells: "              -    -      -      Y   Y    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: all of them when 'everyone' is stored beside batches",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, STORED_BUT_OFF, A_OUT),
    cells: "              -    -      -      Y   Y    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: switched to batches with none made, no reviewer reads any",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, SWITCHED_ON_NONE_MADE, A_OUT),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applications in their batch: no mode stored, no reviewer reads any",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, NO_MODE, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applications in their batch: a mode that is neither, no reviewer reads any",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, ODD_MODE, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applications in their batch: a mode that is neither, and a batch naming Rin and Amara",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, ODD_MODE_WITH_BATCHES, A_IN),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: batches stored as something that is not a list",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, NOT_A_LIST, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applications in their batch: a batch whose id cannot be read",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, BAD_BATCH_ID, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applications in their batch: no settings document",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, MISSING, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Applicants' names",
    ask: (u) => access.canSeeApplicantName(u, THE_INTAKE, BATCHED, A_IN),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Applicants' email addresses",
    ask: (u) => access.canSeeApplicantEmail(u, THE_INTAKE, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Write their own review",
    ask: (u) => access.canWriteOwnReview(u, THE_INTAKE, BATCHED, A_IN, u?.uid ?? ""),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Read their own review",
    ask: (u) => access.canReadOwnReview(u, THE_INTAKE, BATCHED, A_IN, u?.uid ?? ""),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Write a review that is Rin's: Rin alone, never a decider",
    ask: (u) => access.canWriteOwnReview(u, THE_INTAKE, BATCHED, A_IN, "rin"),
    cells: "              -    -      -      Y   -    -         -    -          -         -",
  },
  {
    row: "Read a review that is Rin's as its own reviewer: Rin alone",
    ask: (u) => access.canReadOwnReview(u, THE_INTAKE, BATCHED, A_IN, "rin"),
    cells: "              -    -      -      Y   -    -         -    -          -         -",
  },
  {
    row: "Other reviewers' scores, leans, flags and notes",
    ask: (u) => access.canReadOtherReviews(u, THE_INTAKE, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Pangram results and the Claude read",
    ask: (u) => access.canReadAssessment(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Decide, hold, send",
    ask: (u) => access.canDecide(u, THE_INTAKE, A_IN),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Reverse a sent decision",
    ask: (u) => access.canReverseSentDecision(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Add reviewers and set batches",
    ask: (u) => access.canManageReviewers(u, THE_INTAKE),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Email by stage",
    ask: (u) => access.canEmailByStage(u, THE_INTAKE),
    cells: DECIDERS_ONLY,
  },
  {
    row: "Testimonials",
    ask: (u) => access.canManageTestimonials(u),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Make a term, add a course to a term, edit shared sections",
    ask: (u) => access.canEditTerm(u),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Their own application and its outcome: somebody else's is nobody's to read this way",
    ask: (u) => access.canReadOwnApplication(u, A_IN),
    cells: "              -    -      -      -   -    -         -    -          -         -",
    ownOnly: true,
  },
];

describe("every row of the table, as every account", () => {
  for (const { row, ask, cells, ownOnly } of ROWS) {
    test(row, () => {
      const want = expect(cells);
      const values = Object.values(want);
      if (!ownOnly) {
        assert.ok(values.includes(true) && values.includes(false), `${row}: a row needs an account allowed and one refused`);
      }
      const got = Object.fromEntries(ORDER.map((who) => [who, ask(WHO[who])]));
      assert.deepEqual(got, want, row);
    });
  }

  test("the settings each read: the mode a screen shows, and whether it can be trusted", () => {
    assert.deepEqual([BATCHED.reviewMode, BATCHED.reviewModeUnreadable], ["batches", false]);
    assert.deepEqual([EVERYONE.reviewMode, EVERYONE.reviewModeUnreadable], ["everyone", false]);
    for (const [name, read] of Object.entries({ NO_MODE, ODD_MODE, nothing: settings(undefined) })) {
      // The default a screen shows is "everyone", and it is never what lets a reviewer read everything.
      assert.deepEqual([read.reviewMode, read.reviewModeUnreadable], ["everyone", true], name);
      assert.equal(access.reviewersReadEverything(read), false, name);
    }
    assert.deepEqual(NOT_A_LIST.batches, []);
    assert.deepEqual(BAD_BATCH_ID.batches, []);
    assert.equal(access.reviewersReadEverything(MISSING), false);
    assert.equal(access.reviewersReadEverything(EVERYONE), true);
    assert.equal(access.reviewersReadEverything(STORED_BUT_OFF), true);
  });

  test("their own application: theirs alone, and read-only once sent, by what is stored on it", () => {
    for (const who of ORDER) {
      const user = WHO[who];
      if (!user) {
        assert.equal(access.canReadOwnApplication(user, A_IN), false, "signed out");
        assert.equal(access.canChangeOwnApplication(user, { ...A_IN, stage: "started", sentAt: null }), false);
        continue;
      }
      const own = { termId: TERM, intakeId: INTAKE, uid: user.uid };
      assert.equal(access.canReadOwnApplication(user, own), true, `${who} reads their own`);
      assert.equal(access.canChangeOwnApplication(user, { ...own, stage: "started", sentAt: null }), true, `${who} changes theirs while it is not sent`);
      assert.equal(access.canChangeOwnApplication(user, { ...own, stage: undefined, sentAt: undefined }), true, `${who}: nothing stored says sent`);
      // Sent if either says so, and a stage this build does not know reads as sent.
      for (const sent of [
        { stage: "sent", sentAt: null },
        { stage: "started", sentAt: new Date("2027-01-10T12:00:00Z") },
        { stage: "started", sentAt: "yesterday" },
        { stage: "something-new", sentAt: null },
        { stage: 3, sentAt: null },
      ]) {
        assert.equal(access.canChangeOwnApplication(user, { ...own, ...sent }), false, `${who} changes nothing once ${JSON.stringify(sent)}`);
      }
      assert.equal(access.canChangeOwnApplication(user, { ...A_IN, stage: "started", sentAt: null }), false, `${who} changes nobody else's`);
    }
  });
});

describe("nobody on their own application, an admin included", () => {
  /** Every predicate that takes an application, under every review setting. */
  const STAFF = [
    ["read", (u, a, r) => access.canReadIntakeApplication(u, THE_INTAKE, r, a)],
    ["name", (u, a, r) => access.canSeeApplicantName(u, THE_INTAKE, r, a)],
    ["email", (u, a) => access.canSeeApplicantEmail(u, THE_INTAKE, a)],
    ["write their own review of it", (u, a, r) => access.canWriteOwnReview(u, THE_INTAKE, r, a, u.uid)],
    ["read their own review of it", (u, a, r) => access.canReadOwnReview(u, THE_INTAKE, r, a, u.uid)],
    ["others' reviews", (u, a) => access.canReadOtherReviews(u, THE_INTAKE, a)],
    ["the assessment", (u, a) => access.canReadAssessment(u, THE_INTAKE, a)],
    ["decide", (u, a) => access.canDecide(u, THE_INTAKE, a)],
    ["reverse", (u, a) => access.canReverseSentDecision(u, THE_INTAKE, a)],
  ];

  test("every account as the applicant: every staff predicate refuses, whatever batch they are put in", () => {
    for (const who of ORDER) {
      const user = WHO[who];
      if (!user) continue;
      const own = { termId: TERM, intakeId: INTAKE, uid: user.uid };
      // Their own application put in every batch, so a batch could not be why.
      const everyBatch = settings({
        reviewMode: "batches",
        batches: TWO_BATCHES.map((batch) => ({ ...batch, applicantUids: [...batch.applicantUids, user.uid] })),
      });
      for (const review of [BATCHED, everyBatch, EVERYONE]) {
        for (const [what, ask] of STAFF) {
          assert.equal(ask(user, own, review), false, `${who} may not ${what} on their own application`);
        }
      }
      assert.equal(access.canReadOwnApplication(user, own), true, `${who}'s own is theirs`);
    }
  });

  test("the control: the same accounts may on somebody else's, where the table says", () => {
    assert.equal(access.canDecide(WHO.admin, THE_INTAKE, A_IN), true);
    assert.equal(access.canReverseSentDecision(WHO.admin, THE_INTAKE, A_IN), true);
    assert.equal(access.canReadIntakeApplication(WHO.rin, THE_INTAKE, BATCHED, A_IN), true);
    assert.equal(access.canDecide(WHO.lead, THE_INTAKE, A_IN), true);
  });

  test("a list acted on as a whole leaves the caller's own out: an admin and a lead who applied", () => {
    const atStage = [A_IN, A_OUT, { termId: TERM, intakeId: INTAKE, uid: "ada" }, { termId: TERM, intakeId: INTAKE, uid: "lead" }];
    assert.deepEqual(
      access.withoutOwnApplication(WHO.admin, atStage).map((each) => each.uid),
      ["amara", "dev", "lead"],
      "the admin's own application is not among what they email or batch",
    );
    assert.deepEqual(
      access.withoutOwnApplication(WHO.lead, atStage).map((each) => each.uid),
      ["amara", "dev", "ada"],
      "nor the lead's",
    );
    assert.deepEqual(access.withoutOwnApplication(WHO.lead, ["amara", "lead", "dev"]), ["amara", "dev"], "a list of uids too");
    assert.deepEqual(access.withoutOwnApplication(WHO.rin, atStage).length, 4, "somebody who has not applied leaves nothing out");
    assert.deepEqual(access.withoutOwnApplication(null, atStage), [], "a signed-out caller acts on nothing");
    // The two predicates that let a route act on such a list are a decider's, and take no list.
    assert.equal(access.canEmailByStage(WHO.admin, THE_INTAKE), true);
    assert.equal(access.canManageReviewers(WHO.lead, THE_INTAKE), true);
  });
});

describe("one intake and no other", () => {
  test("an application of another intake is nobody's here, an admin's included: each intake is asked about its own", () => {
    const elsewhere = { termId: TERM, intakeId: OTHER_INTAKE.intakeId, uid: "amara" };
    const anotherTerm = { termId: "autumn-2026__f0rm0001", intakeId: INTAKE, uid: "amara" };
    for (const who of ORDER) {
      for (const application of [elsewhere, anotherTerm]) {
        assert.equal(access.canReadIntakeApplication(WHO[who], THE_INTAKE, EVERYONE, application), false, who);
        assert.equal(access.canDecide(WHO[who], THE_INTAKE, application), false, who);
        assert.equal(access.canSeeApplicantEmail(WHO[who], THE_INTAKE, application), false, who);
      }
    }
    // And on its own intake, its own lead and an admin decide it.
    assert.equal(access.canDecide(WHO.otherLead, OTHER_INTAKE, elsewhere), true);
    assert.equal(access.canDecide(WHO.admin, OTHER_INTAKE, elsewhere), true);
    assert.equal(access.canDecide(WHO.lead, OTHER_INTAKE, elsewhere), false, "this intake's lead is nobody on another");
  });

  test("an empty or malformed term, intake or person on either side matches nothing, an admin included", () => {
    const blankIntake = (over) => ({ ...THE_INTAKE, ...over });
    const cases = [
      [blankIntake({ termId: "", intakeId: "" }), { termId: "", intakeId: "", uid: "amara" }, "both sides empty"],
      [blankIntake({ termId: "" }), { ...A_IN, termId: "" }, "an empty term on both sides"],
      [blankIntake({ intakeId: "" }), { ...A_IN, intakeId: "" }, "an empty intake on both sides"],
      [blankIntake({ termId: "a.b" }), { ...A_IN, termId: "a.b" }, "a term that is not an id"],
      [blankIntake({ intakeId: "x__y" }), { ...A_IN, intakeId: "x__y" }, "an intake that is not an id part"],
      [blankIntake({ intakeId: "constructor" }), { ...A_IN, intakeId: "constructor" }, "a name every object carries"],
      [THE_INTAKE, { ...A_IN, uid: "" }, "no applicant"],
      [THE_INTAKE, { ...A_IN, uid: "a/b" }, "an applicant that is not an id"],
    ];
    for (const [intake, application, why] of cases) {
      for (const who of ["admin", "lead", "rin"]) {
        assert.equal(access.canReadIntakeApplication(WHO[who], intake, EVERYONE, application), false, `${who}: ${why}`);
        assert.equal(access.canDecide(WHO[who], intake, application), false, `${who}: ${why}`);
        assert.equal(access.canReverseSentDecision(WHO[who], intake, application), false, `${who}: ${why}`);
      }
    }
    assert.equal(access.canReadOwnApplication(person("", "member", false), { ...A_IN, uid: "" }), false, "an empty uid owns nothing");
  });

  test("each account's role on the intake", () => {
    const roles = Object.fromEntries(ORDER.map((who) => [who, access.roleOnIntake(WHO[who], THE_INTAKE)]));
    assert.deepEqual(roles, {
      anon: null,
      member: null,
      viewAs: null,
      rin: "reviewer",
      rout: "reviewer",
      rinFallen: null,
      lead: "lead",
      leadFallen: null,
      otherLead: null,
      admin: "admin",
    });
  });

  test("a batch names a reader, it never makes one: somebody in a batch and not on the intake reads nothing", () => {
    const stranger = person("sam", "committee", true);
    const batched = settings({
      reviewMode: "batches",
      batches: [{ id: "first", label: "First", reviewerUids: ["sam"], applicantUids: ["amara"] }],
    });
    assert.equal(access.canReadIntakeApplication(stranger, THE_INTAKE, batched, A_IN), false);
    assert.equal(access.canWriteOwnReview(stranger, THE_INTAKE, batched, A_IN, "sam"), false);
  });

  test("a reviewer whose standing has gone reads nothing in their batch, though both lists still name them", () => {
    assert.equal(access.canReadIntakeApplication(WHO.rinFallen, THE_INTAKE, BATCHED, A_IN), false);
    assert.equal(access.canReadIntakeApplication(WHO.rinFallen, THE_INTAKE, EVERYONE, A_IN), false);
  });
});

// ---------------------------------------------------------------------------
// The two predicates that take no application
// ---------------------------------------------------------------------------

const ACCESS_MODULE = join(SRC, "lib", "applications", "intakes", "access.ts");
const ROLE_PREDICATES = ["roleOnIntake", "isDecider"];

/**
 * Every file in `src`, other than `access.ts`, that imports `roleOnIntake` or
 * `isDecider`, with why it may. Both take no application, so a route gated on
 * either alone skips the refusal of the caller's own application: an entry
 * here says what the file does with the role instead (draws a page's head, or
 * asks a predicate that takes an application before it shows one). Checked
 * both ways.
 */
const USES_THE_ROLE = new Map([
  [
    "src/lib/applications/intakes/byHand/add.ts",
    "asks roleOnIntake whether the caller is an admin or the intake's lead, who may give somebody a place by hand, and whether a second place this term is theirs to give (an admin's alone); no application is read or shown, the caller's own place is refused, and a person who has an application on the intake is refused with the sentence that sends the caller to decide it there",
  ],
  [
    "src/lib/applications/intakes/decide/invite.ts",
    "asks roleOnIntake only whether the caller is an admin, to decide who may make an invitation a second place (an admin alone, with their own message); who may invite at all is canDecide, which refuses the caller's own application, and no application is shown",
  ],
  [
    "src/lib/applications/intakes/review/world.ts",
    "asks roleOnIntake what the caller is on the intake from the term alone (readRoleOnIntake), so a caller with no role makes the server read one document and nothing of the intake; every application is then asked of the predicates that refuse the caller's own",
  ],
  // ADDED (December 2026), with the test of each email of giving a place by hand.
  [
    "src/lib/applications/intakes/byHand/emailTestRecord.ts",
    "asks isDecider whether the caller may send one of the two emails of giving a place by hand to themselves as a test (an admin or that intake's lead, asked before the send and again inside the transaction that records it); the email is drawn with made-up values for a person, addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/whenFree/askTestRecord.ts",
    "asks isDecider whether the caller may send Ask N people's email to themselves as a test (an admin or that intake's lead, asked before the send and again inside the transaction that records it); the email is drawn with made-up values for a person, addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/placing/elsewhereTestRecord.ts",
    "asks isDecider whether the caller may send the ask about another campus to themselves as a test (an admin or that intake's lead, asked before the send and again inside the transaction that records it); the email is drawn with made-up values for a person, addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/confirmationRecord.ts",
    "asks isDecider whether the caller may send an intake's confirmation email to themselves as a test (a decider of that intake, asked before the send and again inside the transaction that records it); the email is a made-up receipt addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/review/read.ts",
    "asks roleOnIntake what the caller is on the intake (nobody, an admin, the lead or a reviewer) to choose which view to build; every application it then shows is asked of canReadIntakeApplication, canSeeApplicantEmail and canReadOtherReviews (all of which refuse the caller's own), and the lists it hands a batch writer pass through withoutOwnApplication",
  ],
  [
    "src/lib/applications/intakes/review/letThrough.ts",
    "asks roleOnIntake whether the caller is an admin, to hold the letting through of an application kept back for a check to an admin alone (and to tell a lead so); who may act on THIS application at all is asked first of canDecide, which refuses the caller's own",
  ],
  [
    "src/lib/applications/intakes/decide/outcomeRecord.ts",
    "asks isDecider whether the caller may send an intake's outcome email to themselves as a test (a decider of that intake, asked before the send and again inside the transaction that records it); the email is a made-up message addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/decide/read.ts",
    "asks roleOnIntake what the caller is on the intake (an admin or the lead may read Ready to send; anybody else is told Not found); every application it then lists is asked of canDecide, which refuses the caller's own",
  ],
  // ADDED (December 2026): an intake's Offers.
  [
    "src/lib/applications/intakes/decide/offers.ts",
    "asks roleOnIntake what the caller is on the intake (an admin or the lead may read Offers; a reviewer is told it is not theirs; anybody else is told nothing), after readRoleOnIntake asked it of the term alone; every application it then lists is asked of canDecide, which refuses the caller's own",
  ],
  // ADDED (December 2026): Remind everyone who hasn't answered.
  [
    "src/lib/applications/intakes/decide/remind.ts",
    "asks roleOnIntake what the caller is on the intake before Remind everyone reads anyone (an admin or the lead; anybody else is told Not found), after readRoleOnIntake asked it of the term alone; everybody it then reaches is asked of canDecide, which refuses the caller's own, and each reminder asks it again in its own transaction",
  ],
  // ADDED (December 2026): a second place's email sent again.
  [
    "src/lib/applications/intakes/decide/resend.ts",
    "asks roleOnIntake whether the caller is an admin, to hold a second place's email sent again to an admin, as its first send was; who may send any email again at all is asked first of canDecide, which refuses the caller's own application",
  ],
  [
    "src/lib/applications/intakes/decide/sendOne.ts",
    "asks roleOnIntake whether the caller is an admin, to hold a second place to an admin's own send; the decision to send at all is asked of canDecide, which refuses the caller's own application",
  ],
  [
    "src/lib/applications/intakes/decide/adminFirst.ts",
    "asks roleOnIntake only whether the caller is an admin, whom a decision that waits for an admin never refuses; it is asked inside each deciding transaction after canDecide, which refuses the caller's own application, so nobody who may not decide reaches it, and it shows no application",
  ],
  [
    "src/lib/applications/intakes/formAccess.ts",
    "asks isDecider whether the caller may edit an intake's own QUESTIONS (a decider of that intake); no application is read, shown or decided on this path, so there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/menu.ts",
    "asks roleOnIntake which intakes the menu lists for the caller and where each opens (an admin and the lead the intake's own address, a reviewer its Review tab); no application is read or shown here, and its one count, Review N, is readIntakeWaiting's, whose every row is asked of canReadIntakeApplication, which refuses the caller's own",
  ],
  [
    "src/lib/applications/intakes/setUp/load.ts",
    "asks roleOnIntake whether the caller is an admin or the intake's lead before an intake's setting up is read (its dates, places, weeks, lead and reviewers by name, its email tests and how many questions it asks); no application is read or shown, and the places held are counted, never named",
  ],
  [
    "src/lib/applications/intakes/write.ts",
    "asks roleOnIntake whether the caller is an admin or the intake's lead before an intake's configuration is changed (its dates, places, weeks, where sessions are held, its checked marks), and that only an admin sends who leads, how people join, the switch or taking a course off; no application is read or shown, and the only applications it counts (whether anybody holds a place) are counted, never named",
  ],
  [
    "src/lib/applications/intakes/byHand/facilitatorTest.ts",
    "asks isDecider whether the caller may send the email to somebody added as a facilitator to themselves as a test (an admin or that intake's lead, asked before the send and again inside the transaction that records it); the email is drawn with a made-up first name, addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/courses/facilitating/add.ts",
    "asks roleOnIntake again, of the term its transaction read, whether the caller is an admin or the intake's lead before it writes a facilitator's standing; no application is read, shown or decided, so there is no applicant to leave out",
  ],
  [
    "src/lib/courses/facilitating/formStore.ts",
    "asks roleOnIntake whether the caller is an admin or the intake's lead before the form for applying to facilitate is read for the Settings card or changed (asked again inside each write's transaction); it reads and writes questions and a closing day, never an application, so there is no applicant to leave out",
  ],
  [
    "src/lib/applications/intakes/byHand/invitationTest.ts",
    "asks isDecider whether the caller may send the invitation to facilitate to themselves as a test (an admin or that intake's lead, asked before the send and again inside the transaction that records it); the email is drawn with a made-up first name, addressed to the caller, so no application is read, shown or decided and there is no applicant to leave out",
  ],
  [
    "src/lib/courses/facilitating/invitationPage.ts",
    "asks isDecider of the intake's LEAD (their stored account, read as a session by standingUserOf), not of the caller, only to decide whether the invited person's own page names that lead as reading their answers: the lead is named while the intake's gate still lets them read them, and the page says the course's lead otherwise; it lets nobody read anything, and no application is read, shown or decided, so there is no applicant to leave out",
  ],
  [
    "src/lib/courses/facilitating/applicationRead.ts",
    "asks roleOnIntake, of the term it read and before anybody is read, whether the caller is an admin, the intake's lead or its reviewer (reviewers read every application to facilitate, batches or none; only an admin or the lead decides); the application read is one to FACILITATE, not one to take the course, and the caller's own is refused and left out of every list and count",
  ],
  [
    "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts",
    "asks isDecider whether the caller is an admin or the intake's lead before a test of an email a decision on an application to facilitate sends is prepared, and again inside the transaction that records it; no application is read, shown or decided, so there is no applicant to leave out",
  ],
]);

function sourceFiles(dir = SRC, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

function resolveLocal(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = join(dirname(fromFile), specifier);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Whether `code` (in `file`) takes either predicate from `access.ts`, by name, as a namespace, or dynamically. */
function takesTheRole(code, file) {
  const statements = /\b(?:import|export)\b([^;]*?)\bfrom\s*["']([^"']+)["']/g;
  for (const match of code.matchAll(statements)) {
    if (resolveLocal(match[2], file) !== ACCESS_MODULE) continue;
    if (/\*/.test(match[1]) || ROLE_PREDICATES.some((name) => new RegExp(`\\b${name}\\b`).test(match[1]))) return true;
  }
  for (const match of code.matchAll(/\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) {
    if (resolveLocal(match[1], file) === ACCESS_MODULE) return true;
  }
  return false;
}

describe("the role predicates are held", () => {
  test("every file that takes roleOnIntake or isDecider is listed with why, both ways", () => {
    const found = sourceFiles()
      .filter((file) => file !== ACCESS_MODULE)
      .filter((file) => takesTheRole(stripSource(readFileSync(file, "utf8"), { keepStrings: true }), file))
      .map(rel)
      .sort();
    assert.deepEqual(
      found,
      [...USES_THE_ROLE.keys()].sort(),
      "a file takes roleOnIntake or isDecider, which take no application and so do not leave the caller's own " +
        "out. Gate on a predicate that takes the application, or list the file in USES_THE_ROLE with what it " +
        "does with the role instead.",
    );
    for (const [file, why] of USES_THE_ROLE) assert.ok(why.length > 40, `${file} needs its reason`);
  });

  test("the walk sees an import by name, a namespace, a re-export and a dynamic one, and nothing else", () => {
    const here = join(SRC, "lib", "applications", "intakes", "someRoute.ts");
    const yes = [
      'import { roleOnIntake } from "./access";',
      'import { canDecide, isDecider as decides } from "@/lib/applications/intakes/access";',
      'import * as access from "./access";',
      'export { isDecider } from "./access";',
      "const access = await import(`./access`);",
    ];
    for (const code of yes) assert.equal(takesTheRole(code, here), true, code);
    const no = [
      'import { canDecide, canReadIntakeApplication } from "./access";',
      'import { roleOnProgramme } from "../access";',
      'import { roleOnIntake } from "./somewhereElse";',
    ];
    for (const code of no) assert.equal(takesTheRole(code, here), false, code);
  });
});

// ---------------------------------------------------------------------------
// The gate of an applicant route for an intake
// ---------------------------------------------------------------------------

/**
 * `requireIntakeApplicant` (`src/lib/applications/intakes/applicantGate.ts`)
 * is the one gate an applicant route for an intake calls, and the marker the
 * boundary guard makes a root of. Run with the session, the view-as marker
 * and the Admin SDK handle faked: a view-as session is refused before the
 * session is even asked, a signed-out caller and a rejected account are
 * refused, and a pending account is let through.
 */
const gateLoader = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    [
      "next/server",
      "export class NextResponse {\n" +
        "  constructor(body, init) { this.body = body; this.status = (init && init.status) || 200; }\n" +
        "  static json(body, init) { return new NextResponse(body, init); }\n" +
        "}",
    ],
    ["@/lib/firebase/admin", "export function getAdminDb() { return globalThis.__intakeGate.db; }"],
    [
      "@/lib/firebase/session",
      "export async function getCurrentUser() { globalThis.__intakeGate.asked += 1; return globalThis.__intakeGate.user; }",
    ],
    [
      "@/lib/firebase/impersonation",
      "export async function assertNotImpersonating() {\n" +
        "  return globalThis.__intakeGate.viewAs ? { status: 403, body: { error: 'view-as' } } : null;\n" +
        "}",
    ],
  ]),
});
const { requireIntakeApplicant } = await gateLoader.loadTs("lib/applications/intakes/applicantGate.ts");

describe("the gate an applicant route for an intake calls", () => {
  const run = async (state) => {
    globalThis.__intakeGate = { db: { fake: true }, asked: 0, viewAs: false, user: null, ...state };
    const answer = await requireIntakeApplicant();
    return { answer, asked: globalThis.__intakeGate.asked };
  };

  test("a view-as session is refused, before the session is asked", async () => {
    const { answer, asked } = await run({ viewAs: true, user: person("mo", "member", false) });
    assert.equal(answer.status, 403);
    assert.equal(asked, 0);
  });

  test("a signed-out caller and a rejected account are refused", async () => {
    assert.equal((await run({ user: null })).answer.status, 401);
    assert.equal((await run({ user: person("ro", "rejected", false) })).answer.status, 403);
  });

  test("a member, and a pending account, are let through with the session and the handle", async () => {
    for (const user of [person("mo", "member", false), person("pat", "pending", false)]) {
      const { answer } = await run({ user });
      assert.equal(answer.user, user);
      assert.deepEqual(answer.db, { fake: true });
    }
  });
});
