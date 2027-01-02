#!/usr/bin/env node
/**
 * DELETE EVERY KAIROS CHOICE, BY HAND.
 *
 * Nothing in the site asks, reads or writes a Kairos choice any more, so the
 * documents written before then (`kairosChoices/{uid}`, one per person who
 * ever changed the choice) are deleted by an admin, once, when the site that
 * no longer asks reaches production. An account's deletion goes on deleting
 * its own document while one is left.
 *
 * Usage, with application default credentials signed in as the project's
 * owner for the run and signed out after (docs/courses-ops.md, "Deleting the
 * Kairos choices"):
 *
 *   node scripts/delete-kairos-choices.mjs --project naisi-uk-dev          # counts, nothing deleted
 *   node scripts/delete-kairos-choices.mjs --project naisi-uk-dev --apply  # counts, then every document deleted
 *
 * `--project` is required and must be one of the two projects; there is no
 * default. It refuses to run while `FIRESTORE_EMULATOR_HOST` is set, which
 * would point it at the emulator. Without `--apply` nothing is deleted. It
 * prints counts only (how many it found, how many it deleted, how many are
 * left), never an id, a name or an address. A second run finds none. It
 * touches no other collection. The work is
 * `scripts/lib/deleteKairosChoices.mjs`, held by
 * `tests/delete-kairos-choices.test.mjs`.
 */

import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { deleteKairosChoices, emulatorRefusal, errorLine, parseArgs, reportLines } from "./lib/deleteKairosChoices.mjs";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.error(args.error);
    process.exit(2);
  }
  const emulator = emulatorRefusal(process.env);
  if (emulator) {
    console.error(emulator);
    process.exit(2);
  }
  if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: args.project });
  const counts = await deleteKairosChoices(getFirestore(), { apply: args.apply });
  for (const line of reportLines(args, counts)) console.log(line);
}

main().catch((err) => {
  console.error(errorLine(err));
  process.exit(1);
});
