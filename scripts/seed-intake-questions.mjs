#!/usr/bin/env node
/**
 * ENTER ONE TERM'S SHARED SECTIONS AND ONE INTAKE'S COURSE SECTIONS.
 *
 * Reads `scripts/data/intake-starter-questions.json` and enters it through the
 * writers the form builder's routes use (`src/lib/applications/intakes/
 * formWrite.ts`), compiled in memory the way the tests compile them. The
 * plan is in `scripts/lib/starterQuestions.mjs`, tested by
 * `tests/intake-starter-questions.test.mjs`.
 *
 * SAFE TO RUN TWICE: sections are matched by name inside their scope, so a
 * second run leaves one copy. It REPLACES an unlocked section of the same
 * name, one a lead has edited by hand included. It replaces nothing that has
 * locked, and leaves a term being deleted or archived alone. What it is about
 * to send goes through the routes' own parsers first, and a refusal stops it.
 *
 * Usage, with application default credentials:
 *
 *   node scripts/seed-intake-questions.mjs --project <id> --term <termId> --intake <intakeId>          # the plan, nothing changed
 *   node scripts/seed-intake-questions.mjs --project <id> --term <termId> --intake <intakeId> --write  # the plan, then written
 *
 * It writes to naisi-uk-dev only, and refuses the production project by name. It never sends email.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createLoader } from "../tests/lib/tsLoader.mjs";
import { applyStarter, checkProject } from "./lib/starterQuestions.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = { project: null, term: null, intake: null, write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write") out.write = true;
    else if (arg === "--project" || arg === "--term" || arg === "--intake") {
      out[arg.slice(2)] = argv[i + 1] ?? null;
      i += 1;
    } else return { error: `Unknown argument ${JSON.stringify(arg)}.` };
  }
  const refused = checkProject(out.project);
  if (refused) return { error: refused };
  if (!out.term || !out.intake) return { error: "Say --term and --intake." };
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.error(args.error);
    process.exit(2);
  }
  if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: args.project });
  const db = getFirestore();
  // `server-only` only stops a browser bundle importing a module; here nothing is bundled.
  const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
  const lib = {
    write: await loadTs("lib/applications/intakes/formWrite.ts"),
    normalise: await loadTs("lib/applications/intakes/formNormalise.ts"),
    parse: await loadTs("lib/applications/intakes/formParse.ts"),
  };
  const data = JSON.parse(readFileSync(join(HERE, "data", "intake-starter-questions.json"), "utf8"));
  console.log(`${args.write ? "Writing" : "Plan only (add --write to enter these)"}: ${args.project}, term ${args.term}, intake ${args.intake}`);
  const done = await applyStarter({ db, lib, termId: args.term, intakeId: args.intake, data, write: args.write, log: (line) => console.log(line) });
  if (!done.ok) {
    console.error(done.lines[0]);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
