/**
 * THE WORDS AN APPLICANT NEVER READS (run via `npm test`).
 *
 * Applicants never see "waitlist", "rejected", "pool", "on hold", "score" or
 * "lean": a person who has sent an application is told one sentence while we
 * read, and nothing of what the committee thinks or does. This suite reads
 * the files that write sentences for the apply screens, an application's own
 * page and the confirmation email, and matches those words as WHOLE words in
 * every sentence in them (a string with a space in it, and the text of a
 * JSX element). A sentence in a comment is for a maintainer and is not read.
 *
 * It also holds the one sentence applicants see while we read to the same
 * words everywhere it is said.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const FILES = [
  "src/features/applications/applyIntake/words.ts",
  "src/features/applications/applyIntake/IntakeApply.tsx",
  "src/features/applications/applyIntake/QuestionField.tsx",
  "src/features/applications/applyIntake/ApplyCard.tsx",
  "src/features/applications/applyIntake/ConfirmEmailButton.tsx",
  "src/features/applications/applyIntake/confirmClient.ts",
  "src/features/applications/applyIntake/ReadOnlyAnswers.tsx",
  "src/features/applications/applyIntake/SentAccessRequirements.tsx",
  "src/features/applications/applyIntake/sendGate.ts",
  "src/features/applications/applyIntake/OutcomeSlot.tsx",
  "src/features/applications/applyIntake/OutcomeCard.tsx",
  "src/features/applications/applyIntake/OutcomeReply.tsx",
  "src/features/applications/applyIntake/outcomeWords.ts",
  "src/features/applications/home/newsLine.ts",
  "src/lib/applications/intakes/apply/replyRules.ts",
  "src/lib/applications/intakes/apply/replyStore.ts",
  "src/lib/applications/intakes/apply/ownOutcome.ts",
  "src/lib/applications/intakes/confirmationWords.ts",
  "src/lib/applications/intakes/apply/model.ts",
  "src/lib/applications/intakes/apply/answers.ts",
  "src/lib/applications/intakes/apply/progress.ts",
  "src/lib/applications/intakes/apply/window.ts",
  "src/emails/ApplicationReceivedEmail.tsx",
  "src/app/(public)/apply/[roundId]/[intakeId]/page.tsx",
  "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx",
];

const BANNED = /\b(?:waitlist(?:ed|s)?|wait-list(?:ed)?|rejected|rejection|pool(?:ed|s)?|on hold|held|flagged|review queue|scores?|scored|scoring|leans?|leaning)\b/i;

function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Every sentence in a file: strings that hold a space, and the text of JSX elements. */
function sentences(source) {
  const code = withoutComments(source);
  const found = [];
  for (const match of code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
    const text = match[1] ?? match[2] ?? match[3] ?? "";
    if (/\s/.test(text.trim())) found.push(text);
  }
  for (const match of code.matchAll(/>([^<>{}\n][^<>{}]*)</g)) {
    if (/[A-Za-z]/.test(match[1])) found.push(match[1]);
  }
  return found;
}

describe("nothing an applicant reads uses the words they never see", () => {
  for (const file of FILES) {
    test(file, () => {
      const found = sentences(read(file));
      for (const sentence of found) {
        assert.doesNotMatch(sentence, BANNED, `${file} says: ${sentence}`);
      }
    });
  }

  test("the files are really read: the sentences are found", () => {
    assert.ok(sentences(read(FILES[0])).length > 40);
    assert.match(sentences("const a = 'we are on hold here';").join(" "), BANNED, "the scan can fail");
  });

  test("every file that writes sentences for the screens is on the list", () => {
    const folder = "src/features/applications/applyIntake";
    const listed = FILES.filter((file) => file.startsWith(folder)).map((file) => file.slice(folder.length + 1));
    const present = readdirSync(join(ROOT, folder)).filter((name) => /\.tsx?$/.test(name) && name !== "client.ts" && name !== "useApplySaver.ts" && name !== "saveQueue.ts");
    assert.deepEqual(listed.sort(), present.sort());
  });
});

describe("the one sentence applicants see while we read", () => {
  test("is the same wherever it is said", () => {
    const sentence = "We’re reading applications as they come in, and we’ll be in touch.";
    assert.ok(read("src/lib/applications/intakes/confirmationWords.ts").includes(sentence));
    const words = read("src/features/applications/applyIntake/words.ts");
    assert.ok(words.includes("WHILE_WE_READ"), "the screens take it from the one place it is written");
    assert.equal((words.match(/We’re reading applications/g) ?? []).length, 0);
  });
});
