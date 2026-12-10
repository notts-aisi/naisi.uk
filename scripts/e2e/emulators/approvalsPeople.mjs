/**
 * THE PEOPLE THE APPROVALS SPEC OWNS: made-up accounts that are waiting to be
 * approved, each with a finished profile, on a reserved domain.
 *
 * They are NOT in `PEOPLE` and are not written by the seed: `reset()` writes
 * them, and the runner calls it right before the approvals spec runs (and
 * before every repeat of it), so no other spec ever sees them waiting or
 * approved. `reset()` puts the SAME accounts back: the Auth account is made
 * when it is missing, and the `users` document is replaced whole, so a
 * previous run's `approvedAt`, `approvedBy` and role are gone.
 *
 * Run directly (`node scripts/e2e/emulators/approvalsPeople.mjs`), it resets
 * and exits: that is how the runner calls it, with the emulators' addresses in
 * its environment. It refuses to write unless the seed's own emulators-only
 * checks pass.
 */
import { pathToFileURL } from "node:url";
import { SEEDED_PASSWORD } from "./config.mjs";
import { PEOPLE } from "./people.mjs";
import { assertEmulatorsOnly, seedAuth, seedDb, userDocument } from "./seed.mjs";

// Built from the seeded waiting account with a confirmed university email, so a person here is exactly that kind
// of account and nothing in this file sets any privilege.
const waiting = (uid, displayName) => ({
  ...PEOPLE.confirmedWaiting,
  uid,
  displayName,
  email: `${uid}@example.com`,
  universityEmail: `${uid}@students.example.com`,
});

/** How many accounts the one journey approves, one after another. */
export const JOURNEY = [
  waiting("spec-approvals-one", "Maren Ashgrove"),
  waiting("spec-approvals-two", "Tobias Larkfield"),
  waiting("spec-approvals-three", "Isolde Pennywhistle"),
  waiting("spec-approvals-four", "Casper Whitlow"),
  waiting("spec-approvals-five", "Linnea Hartwell"),
  waiting("spec-approvals-six", "Osric Dunmere"),
];

/** The two for the step with a second session open: the first is approved, the second is left waiting. */
export const SECOND_SESSION = {
  approved: waiting("spec-approvals-seven", "Perrin Copperfield"),
  left: waiting("spec-approvals-eight", "Yvaine Rookwood"),
};

export const APPROVALS_PEOPLE = [...JOURNEY, SECOND_SESSION.approved, SECOND_SESSION.left];

/** Makes every one of these accounts fresh and waiting again. */
export async function reset() {
  assertEmulatorsOnly();
  const auth = seedAuth();
  const db = seedDb();
  for (const who of APPROVALS_PEOPLE) {
    try {
      await auth.getUser(who.uid);
    } catch (err) {
      if (err?.code !== "auth/user-not-found") throw err;
      await auth.createUser({ uid: who.uid, email: who.email, password: SEEDED_PASSWORD, displayName: who.displayName, emailVerified: true });
    }
    // Replaced whole (no merge), so nothing of an earlier approval survives.
    await db.doc(`users/${who.uid}`).set(userDocument(who));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await reset();
  console.log(`[approvals] ${APPROVALS_PEOPLE.length} waiting accounts put back.`);
}
