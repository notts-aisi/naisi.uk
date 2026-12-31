/**
 * What waits for the next privacy policy version. Each id, written `PL-<step>-<n>`, names an entry in a list kept outside this repository.
 * An entry holds the files under src that a walk of tests/privacy-policy.test.mjs finds on none of its lists, the Firestore collections that are its, and the labels of that test it meets.
 * tests/policy-awaiting.test.mjs holds every entry, and fails a pull request into main while this list holds anything.
 */
export const AWAITING = [
  {
    id: "PL-s16-1",
    files: [],
    collections: [],
    labels: [
      "a place given without an application, and who gave it and when",
      "who reads a leaver's reason, where it is kept, and where a reason for giving a place back early is",
    ],
  },
  {
    id: "PL-s16-2",
    files: [],
    collections: [],
    labels: [],
  },
  {
    id: "PL-s16-3",
    files: [],
    collections: [],
    labels: ["an unanswered offer reminded, given more time or withdrawn, and what is recorded"],
  },
  {
    id: "PL-st23a-1",
    files: [],
    collections: [],
    labels: [
      "an earlier version kept when a question's way of being answered changes",
      "work added after a session, and what is kept when it changes",
    ],
  },
  {
    id: "PL-st23a-2",
    files: [],
    collections: [],
    labels: ["the team's ratings of written work, never shown to the person rated"],
  },
  {
    id: "PL-f4a-1",
    files: [],
    collections: [],
    labels: [],
  },
  {
    id: "PL-f16-1",
    files: [],
    collections: [],
    labels: ["written answers"],
  },
  {
    id: "PL-w3-1",
    files: [],
    collections: [],
    labels: [
      "work added after a session, and what is kept when it changes",
      "changing your work, and what is read before it is sent",
    ],
  },
  {
    id: "PL-b7a-1",
    files: [],
    collections: [],
    labels: [
      "the reason for a conduct flag is admins' alone, and anybody else may see only a marker",
      "the staff records a deletion leaves, the openings of sealed predictions and survey answers among them",
    ],
  },
  {
    id: "PL-kairos-1",
    files: [],
    collections: [],
    labels: ["what goes to Kairos unless you say no"],
  },
];
