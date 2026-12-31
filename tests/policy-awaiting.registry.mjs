/**
 * What waits for the next privacy policy version. Each id, written `PL-` and three digits, names an entry in a list kept outside this repository.
 * An entry holds the files under src that a walk of tests/privacy-policy.test.mjs finds on none of its lists, the Firestore collections that are its, and the labels of that test it meets.
 * tests/policy-awaiting.test.mjs holds every entry, and fails a pull request into main while this list holds anything.
 */
export const AWAITING = [
  {
    id: "PL-001",
    files: [],
    collections: [],
    labels: [
      "a place given without an application, and who gave it and when",
      "who reads a leaver's reason, where it is kept, and where a reason for giving a place back early is",
    ],
  },
  {
    id: "PL-002",
    files: [],
    collections: [],
    labels: [],
  },
  {
    id: "PL-003",
    files: [],
    collections: [],
    labels: ["an unanswered offer reminded, given more time or withdrawn, and what is recorded"],
  },
  {
    id: "PL-004",
    files: [],
    collections: [],
    labels: [
      "an earlier version kept when a question's way of being answered changes",
      "work added after a session, and what is kept when it changes",
    ],
  },
  {
    id: "PL-005",
    files: [],
    collections: [],
    labels: ["the team's ratings of written work, never shown to the person rated"],
  },
  {
    id: "PL-006",
    files: [],
    collections: [],
    labels: [],
  },
  {
    id: "PL-007",
    files: [],
    collections: [],
    labels: ["written answers"],
  },
  {
    id: "PL-008",
    files: [],
    collections: [],
    labels: [
      "work added after a session, and what is kept when it changes",
      "changing your work, and what is read before it is sent",
    ],
  },
  {
    id: "PL-009",
    files: [],
    collections: [],
    labels: [
      "the reason for a conduct flag is admins' alone, and anybody else may see only a marker",
      "the staff records a deletion leaves, the openings of sealed predictions and survey answers among them",
    ],
  },
  {
    id: "PL-010",
    files: [],
    collections: [],
    labels: ["what goes to Kairos unless you say no"],
  },
  {
    id: "PL-011",
    files: [],
    collections: [],
    labels: ["session reports, who reads them, and asking for what is written about you"],
  },
  {
    id: "PL-012",
    files: [],
    collections: [],
    labels: ["what a conduct record may count for, and that no record decides alone"],
  },
  {
    id: "PL-013",
    files: [],
    collections: [],
    labels: ["attendance registers"],
  },
  {
    id: "PL-014",
    files: [],
    collections: [],
    labels: ["participant notes", "what a programme's lead sees once it is running"],
  },
  {
    id: "PL-015",
    files: [],
    collections: [],
    labels: [],
  },
  {
    id: "PL-016",
    files: [],
    collections: [],
    labels: [],
  },
];
