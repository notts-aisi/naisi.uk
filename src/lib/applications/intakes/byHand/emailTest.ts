import { createHash } from "node:crypto";
import type { ConfirmationTestStanding } from "../confirmationTest";
import type { IntakeSettingsDoc } from "../model";
import * as W from "./words";

/**
 * THE TEST OF EACH OF THE TWO EMAILS OF GIVING A PLACE BY HAND, AND WHETHER
 * IT STILL COUNTS: the mechanism every email of an intake is tested by
 * (`../confirmationTest.ts`, `../decide/outcomeTest.ts`, and the When people
 * are free asks' `../whenFree/askTest.ts`). An email may go only after
 * somebody has sent themselves it, as it is worded now, for THIS intake. The
 * record is `intakeSettings.emailTests["added-by-hand"]` for "You have a place
 * on …" and `["join-link"]` for "Join NAISI" (`byUid`, `at`, and a fingerprint
 * of the words it went with); it stops counting the moment a sentence changes,
 * because the comparison is made here, where it is used.
 *
 * Neither email has wording of the intake's own: each is drawn with fixed
 * sample values, so the fingerprint is of the email's own words. "You have a
 * place" is two emails, its two forms (before the groups go out, and with a
 * group), as the Interview email's test is two: together they carry every
 * sentence it can say.
 *
 * Pure: no Firestore import and no clock.
 */

/** The two emails, as the dialog and the route name them. */
export type ByHandEmail = "added" | "join-link";
export const BY_HAND_EMAILS: readonly ByHandEmail[] = ["added", "join-link"];

/** Each email's kind, in `emailTests`. */
export const BY_HAND_TEST_KIND = { added: "added-by-hand", "join-link": "join-link" } as const;

/** The fixed values a test is drawn with, where a person's own would go. */
export const BY_HAND_SAMPLE = {
  firstName: "Sample",
  who: "Sample sender",
  courseName: "Sample course",
  term: "Sample term",
  week1: "Mon 14 Jan",
  groupsBy: "Wed 9 Jan",
  group: { name: "Sample group", when: "Mondays at 6pm", campus: "Sample campus" },
  registerLink: "https://example.org/register",
};

/** One email as a test draws it: its subject, its paragraphs, its one button and the lines after it. */
export type ByHandTestEmail = { subject: string; paragraphs: string[]; button: { label: string; href: string }; after: string[] };

/**
 * The emails a test of one kind is: "You have a place" in its two forms, "Join NAISI" in its one. `course` and `term`
 * are the intake's own when a test is sent; the fingerprint is taken with the sample's.
 */
export function byHandTestEmails(
  email: ByHandEmail,
  values: { courseName: string; term: string; who: string; placeLink: string; registerLink: string } = {
    courseName: BY_HAND_SAMPLE.courseName,
    term: BY_HAND_SAMPLE.term,
    who: BY_HAND_SAMPLE.who,
    placeLink: "https://example.org/applications/sample-term/sample-course",
    registerLink: BY_HAND_SAMPLE.registerLink,
  },
): ByHandTestEmail[] {
  if (email === "join-link") {
    return [
      {
        subject: W.JOIN_SUBJECT,
        paragraphs: [W.joinFirstParagraph(values.who, values.courseName)],
        button: { label: W.MAKE_AN_ACCOUNT, href: values.registerLink },
        after: [W.JOIN_IGNORE],
      },
    ];
  }
  const facts = { who: values.who, courseName: values.courseName, week1: BY_HAND_SAMPLE.week1 };
  return [
    { ...facts, group: null, groupsBy: BY_HAND_SAMPLE.groupsBy },
    { ...facts, group: BY_HAND_SAMPLE.group, groupsBy: null },
  ].map((form) => ({
    subject: W.addedSubject(values.courseName, values.term),
    paragraphs: [W.addedParagraph(BY_HAND_SAMPLE.firstName, form)],
    button: { label: W.SEE_YOUR_PLACE, href: values.placeLink },
    after: [],
  }));
}

/** What one email says now, drawn with the fixed sample values. */
export function byHandFingerprint(email: ByHandEmail): string {
  return createHash("sha256").update(JSON.stringify([BY_HAND_TEST_KIND[email], byHandTestEmails(email)]), "utf8").digest("hex");
}

export function byHandTestStanding(email: ByHandEmail, settings: Pick<IntakeSettingsDoc, "emailTests">): ConfirmationTestStanding {
  const test = settings.emailTests[BY_HAND_TEST_KIND[email]];
  if (!test) return { state: "none" };
  return { state: test.wording === byHandFingerprint(email) ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has somebody tested this email as it is worded now, for this intake? */
export function byHandTestIsCurrent(email: ByHandEmail, settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  return byHandTestStanding(email, settings).state === "fresh";
}
