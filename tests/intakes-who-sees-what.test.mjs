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
 * and one refused. Batches are run on, off, switched on with none made, and
 * left stored while switched off.
 *
 * Real: `access.ts`, `isNamedWithStanding` and the bars behind it. Faked:
 * `server-only`. Nothing is read: the predicates are pure.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const access = await loadTs("lib/applications/intakes/access.ts");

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

/** Batches on: Rin reads Amara's, Rout reads Dev's. */
const BATCHED = {
  reviewMode: "batches",
  batches: [
    { id: "first", label: "First batch", reviewerUids: ["rin"], applicantUids: ["amara"] },
    { id: "second", label: "Second batch", reviewerUids: ["rout"], applicantUids: ["dev"] },
  ],
};
const EVERYONE = { reviewMode: "everyone", batches: [] };
const SWITCHED_ON_NONE_MADE = { reviewMode: "batches", batches: [] };
const STORED_BUT_OFF = { reviewMode: "everyone", batches: BATCHED.batches };

/** `Y` allowed, `-` refused, one character per account in `ORDER`. */
function expect(row) {
  const cells = row.replace(/ /g, "");
  assert.equal(cells.length, ORDER.length, `a row of ${ORDER.length} cells: ${row}`);
  return Object.fromEntries(ORDER.map((who, i) => [who, cells[i] === "Y"]));
}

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
    row: "Applications in their batch: all of them, with no batches",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, EVERYONE, A_IN),
    cells: "              -    -      -      Y   Y    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: all of them, switched to batches with none made",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, SWITCHED_ON_NONE_MADE, A_OUT),
    cells: "              -    -      -      Y   Y    -         Y    -          -         Y",
  },
  {
    row: "Applications in their batch: all of them, batches stored and switched off",
    ask: (u) => access.canReadIntakeApplication(u, THE_INTAKE, STORED_BUT_OFF, A_OUT),
    cells: "              -    -      -      Y   Y    -         Y    -          -         Y",
  },
  {
    row: "Applicants' names",
    ask: (u) => access.canSeeApplicantName(u, THE_INTAKE, BATCHED, A_IN),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Applicants' email addresses",
    ask: (u) => access.canSeeApplicantEmail(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         Y    -          -         Y",
  },
  {
    row: "Write their own review",
    ask: (u) => access.canWriteReview(u, THE_INTAKE, BATCHED, A_IN),
    cells: "              -    -      -      Y   -    -         Y    -          -         Y",
  },
  {
    row: "Other reviewers' scores, leans, flags and notes",
    ask: (u) => access.canReadOtherReviews(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         Y    -          -         Y",
  },
  {
    row: "Pangram results and the Claude read",
    ask: (u) => access.canReadAssessment(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Decide, hold, send",
    ask: (u) => access.canDecide(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         Y    -          -         Y",
  },
  {
    row: "Reverse a sent decision",
    ask: (u) => access.canReverseSentDecision(u, THE_INTAKE, A_IN),
    cells: "              -    -      -      -   -    -         -    -          -         Y",
  },
  {
    row: "Add reviewers and set batches",
    ask: (u) => access.canManageReviewers(u, THE_INTAKE),
    cells: "              -    -      -      -   -    -         Y    -          -         Y",
  },
  {
    row: "Email by stage",
    ask: (u) => access.canEmailByStage(u, THE_INTAKE),
    cells: "              -    -      -      -   -    -         Y    -          -         Y",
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

  test("their own application: theirs alone, and read-only once sent", () => {
    for (const who of ORDER) {
      const user = WHO[who];
      if (!user) {
        assert.equal(access.canReadOwnApplication(user, A_IN), false, "signed out");
        continue;
      }
      const own = { termId: TERM, intakeId: INTAKE, uid: user.uid };
      assert.equal(access.canReadOwnApplication(user, own), true, `${who} reads their own`);
      assert.equal(access.canChangeOwnApplication(user, { ...own, sent: false }), true, `${who} changes their own while it is not sent`);
      assert.equal(access.canChangeOwnApplication(user, { ...own, sent: true }), false, `${who} changes nothing once it is sent`);
      assert.equal(access.canChangeOwnApplication(user, { ...A_IN, sent: false }), false, `${who} changes nobody else's`);
    }
  });
});

describe("nobody on their own application, an admin included", () => {
  /** Every predicate that takes an application, under every review setting. */
  const STAFF = [
    ["read", (u, a, r) => access.canReadIntakeApplication(u, THE_INTAKE, r, a)],
    ["name", (u, a, r) => access.canSeeApplicantName(u, THE_INTAKE, r, a)],
    ["email", (u, a) => access.canSeeApplicantEmail(u, THE_INTAKE, a)],
    ["write a review", (u, a, r) => access.canWriteReview(u, THE_INTAKE, r, a)],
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
      const everyBatch = {
        reviewMode: "batches",
        batches: BATCHED.batches.map((batch) => ({ ...batch, applicantUids: [...batch.applicantUids, user.uid] })),
      };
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
    const batched = {
      reviewMode: "batches",
      batches: [{ id: "first", label: "First", reviewerUids: ["sam"], applicantUids: ["amara"] }],
    };
    assert.equal(access.canReadIntakeApplication(stranger, THE_INTAKE, batched, A_IN), false);
    assert.equal(access.canWriteReview(stranger, THE_INTAKE, batched, A_IN), false);
  });

  test("a reviewer whose standing has gone reads nothing in their batch, though both lists still name them", () => {
    assert.equal(access.canReadIntakeApplication(WHO.rinFallen, THE_INTAKE, BATCHED, A_IN), false);
    assert.equal(access.canReadIntakeApplication(WHO.rinFallen, THE_INTAKE, EVERYONE, A_IN), false);
  });

  test("an application with no applicant is nobody's", () => {
    const nobody = { termId: TERM, intakeId: INTAKE, uid: "" };
    for (const who of ORDER) {
      assert.equal(access.canReadIntakeApplication(WHO[who], THE_INTAKE, EVERYONE, nobody), false, who);
      assert.equal(access.canReadOwnApplication(WHO[who], nobody), false, who);
    }
  });
});
