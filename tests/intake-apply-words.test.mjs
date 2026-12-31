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
 *
 * "WAITING LIST" IS ALLOWED IN ONE SENTENCE AND NOWHERE ELSE: the sentence a
 * person put on the waiting list reads, in the email and on their page, "We
 * can’t offer you a place yet and have put you on the waiting list."
 * (`WAITING_LIST_SENTENCE`). That exact sentence is taken out of a
 * string before it is matched; "waiting list" anywhere else an applicant reads
 * fails, and "waitlist" as one word fails everywhere, that sentence included.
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
  // Their group, once Send groups asks them to accept it: the box and its three choices, the facts and the route's words.
  "src/features/applications/applyIntake/GroupAnswer.tsx",
  "src/lib/applications/intakes/apply/groupAnswer.ts",
  "src/lib/applications/intakes/apply/groupAnswerStore.ts",
  "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/route.ts",
  // Asking for a different group: the page, its form, the facts, the store and the route's words.
  "src/features/applications/applyIntake/GroupAskForm.tsx",
  "src/lib/applications/intakes/apply/groupAsk.ts",
  "src/lib/applications/intakes/apply/groupAskWords.ts",
  "src/lib/applications/intakes/apply/groupAskStore.ts",
  "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/ask/route.ts",
  "src/app/(public)/applications/[roundId]/[intakeId]/different-group/page.tsx",
  // "Is this still when you're free?", a place's page about the person's week and campuses, and the way to it.
  "src/features/applications/applyIntake/freeWords.ts",
  "src/features/applications/applyIntake/freeSave.ts",
  "src/features/applications/applyIntake/ConfirmFree.tsx",
  "src/features/applications/applyIntake/WeekShown.tsx",
  "src/lib/applications/intakes/apply/freePage.ts",
  "src/lib/applications/intakes/apply/placing.ts",
  "src/features/applications/home/newsLine.ts",
  "src/lib/applications/intakes/apply/replyRules.ts",
  "src/lib/applications/intakes/apply/replyStore.ts",
  "src/lib/applications/intakes/apply/ownOutcome.ts",
  // The sentences the waiting list's card and an interview's card share with their emails.
  "src/lib/applications/intakes/apply/outcome.ts",
  "src/lib/applications/intakes/confirmationWords.ts",
  "src/lib/applications/intakes/apply/model.ts",
  "src/lib/applications/intakes/apply/answers.ts",
  "src/lib/applications/intakes/apply/progress.ts",
  "src/lib/applications/intakes/apply/window.ts",
  "src/emails/ApplicationReceivedEmail.tsx",
  "src/app/(public)/apply/[roundId]/[intakeId]/page.tsx",
  "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx",
  "src/app/(public)/applications/[roundId]/[intakeId]/free/page.tsx",
  // Applying to facilitate a course: the page, its client part, its loader and every sentence it says.
  "src/lib/courses/facilitating/applyWords.ts",
  "src/lib/courses/facilitating/applyPage.ts",
  "src/features/applications/facilitate/FacilitateApply.tsx",
  "src/app/(public)/applications/[roundId]/[intakeId]/facilitate/page.tsx",
];

const BANNED = /\b(?:waitlist(?:ed|s)?|wait-list(?:ed)?|waiting[\s-]+lists?|rejected|rejection|pool(?:ed|s)?|on hold|held|flagged|review queue|scores?|scored|scoring|leans?|leaning)\b/i;

/** The waiting list's sentence, the one place "waiting list" may stand. Read from the file that writes it, so the two cannot drift. */
const WAITING_LIST_SENTENCE = "We can’t offer you a place yet and have put you on the waiting list.";

/** A sentence as it is matched: the waiting list's sentence, exactly, taken out, and nothing else. */
const matched = (sentence) => sentence.split(WAITING_LIST_SENTENCE).join(" ");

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
        assert.doesNotMatch(matched(sentence), BANNED, `${file} says: ${sentence}`);
      }
    });
  }

  test("the files are really read: the sentences are found", () => {
    assert.ok(sentences(read(FILES[0])).length > 40);
    assert.match(sentences("const a = 'we are on hold here';").join(" "), BANNED, "the scan can fail");
  });

  test("the waiting list's words stand in its one sentence alone", () => {
    assert.ok(read("src/lib/applications/intakes/apply/outcome.ts").includes(`"${WAITING_LIST_SENTENCE}"`), "the sentence is written where the test reads it from");
    assert.doesNotMatch(matched(WAITING_LIST_SENTENCE), BANNED, "the sentence itself passes");
    assert.doesNotMatch(matched(`Thank you for applying. ${WAITING_LIST_SENTENCE}`), BANNED);
    for (const elsewhere of [
      "You are on the waiting list.",
      "We have put you on the waiting-list.",
      "Waiting lists move slowly.",
      `${WAITING_LIST_SENTENCE} You are third on the waiting list.`,
      "We can’t offer you a place yet and have put you on the waitlist.",
    ]) {
      assert.match(matched(elsewhere), BANNED, elsewhere);
    }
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
