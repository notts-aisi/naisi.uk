import { createHash } from "node:crypto";
import { MAIN_CAMPUSES, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { typed, type PlacementWhere } from "@/lib/courses/placementEmail";
import {
  GROUP_ANSWER_SIGN_OFF,
  groupAnswerFirstSession,
  groupAnswerGreeting,
  groupAnswerWhen,
  groupAnswerWhereLine,
} from "@/lib/courses/sendGroups/answerEmail";
import type { Block } from "@/lib/firestore/newsletterBlocks";
import type { ConfirmationTestStanding } from "../confirmationTest";
import type { IntakeSettingsDoc } from "../model";
import { ownApplicationPath } from "../apply/groupAnswer";

/**
 * THE TWO EMAILS ABOUT AN ASK FOR A DIFFERENT GROUP, every word of each in
 * this one place, and the test of both to yourself.
 *
 *  - THE MOVE ("You’re now in {group}"): sent to the person, and to nobody
 *    else, once a move to a group they asked for is written. Their group's
 *    box as the group email draws it (its name, when, where, its first
 *    session; an online group "Online", never a link), that it is settled,
 *    and where to ask if their plans change.
 *  - WRITE BACK ("Your group for {course}", the owner's approved words): the
 *    decider's own words, that their place is safe and their group is still
 *    the one they were given, and a button to their own page, where they
 *    accept it or ask again.
 *
 * FIXED WORDS, NOT AN EMAIL DESIGNS TEMPLATE: nobody edits them on the site.
 * Each value a person typed goes in through the placement email's own door
 * (`typed`): one line, escaped. A change of words here is a deploy, and the
 * fingerprint the test to yourself is held to (`groupAskFingerprint`, taken
 * over both emails drawn with fixed samples) changes with it.
 *
 * THE TEST TO YOURSELF, as every email of an intake: neither may go until
 * somebody has sent themselves both, as they are worded now, for THIS intake
 * (`intakeSettings.emailTests["different-group"]`, `byUid`, `at` and the
 * fingerprint). It stops counting the moment a sentence changes, because the
 * comparison is made here, where it is used. Pure: no Firestore import and
 * no clock.
 */

// ---------------------------------------------------------------------------
// The move
// ---------------------------------------------------------------------------

/** "You’re now in {group}". */
export const movedAsAskedSubject = (group: string) => `You’re now in ${group}`;
export const MOVED_AS_ASKED_FIRST = "You asked for a different group, and we’ve moved you. This is your group now:";
export const MOVED_AS_ASKED_SETTLED = "It’s settled: you don’t need to do anything.";
export const MOVED_AS_ASKED_LATER = "If your plans change later, you can ask on your course page to swap for one week or to move for good.";

export type MovedAsAskedFacts = {
  /** Their first name. Empty greets them as "there". */
  firstName: string;
  groupName: string;
  session: { weekday: number; startTimeLocal: string; durationMinutes: number };
  where: PlacementWhere | null;
  campus: GroupCampus | null;
  /** "Wed 3 Mar": its first session, or its next once it has met. Null when none can be dated. */
  firstSession: string | null;
};

const html = (value: string | null | undefined): string => typed(value)?.html ?? "";
const text = (value: string | null | undefined): string => typed(value)?.text ?? "";
const first = (name: string) => text(name).split(" ")[0] ?? "";

/** The move's email: the box, and the lines around it. A group with no name reads "Your new group". */
export function composeMovedAsAsked(facts: MovedAsAskedFacts): { subject: string; blocks: Block[] } {
  const group = text(facts.groupName) || "your new group";
  const when = groupAnswerWhen(facts.session);
  const where = groupAnswerWhereLine(facts.where, facts.campus);
  const box = [
    `<strong>${html(group)}</strong>`,
    ...(when ? [html(when)] : []),
    ...(where ? [html(where)] : []),
    ...(facts.firstSession ? [html(groupAnswerFirstSession(facts.firstSession))] : []),
  ];
  const paragraphs = [
    `<p>${html(groupAnswerGreeting(first(facts.firstName)))}</p>`,
    `<p>${MOVED_AS_ASKED_FIRST}</p>`,
    `<p>${box.join("<br />")}</p>`,
    `<p>${MOVED_AS_ASKED_SETTLED}</p>`,
    `<p>${MOVED_AS_ASKED_LATER}</p>`,
    `<p>${GROUP_ANSWER_SIGN_OFF}</p>`,
  ];
  return { subject: movedAsAskedSubject(group), blocks: [{ id: "moved-as-asked", type: "richText", html: paragraphs.join("") }] };
}

// ---------------------------------------------------------------------------
// Write back
// ---------------------------------------------------------------------------

/** "Your group for {course}". */
export const writtenBackSubject = (course: string) => `Your group for ${course}`;
/** "Hi {first name}, you asked for a different group." */
export const writtenBackOpening = (firstName: string) => `Hi ${firstName || "there"}, you asked for a different group.`;
/** "Your place is safe, and your group is still {group}, {day and time}, {campus}." */
export const writtenBackStill = (group: string, when: string | null, campus: string | null) =>
  `Your place is safe, and your group is still ${[group, when, campus].filter(Boolean).join(", ")}.`;
export const WRITTEN_BACK_ASK = "Please open your page and tell us whether you can make it.";
export const OPEN_MY_PAGE = "Open my page";

export type WrittenBackFacts = {
  firstName: string;
  /** The course, as the offer named it. */
  courseName: string;
  /** The decider's own words, one line. */
  words: string;
  groupName: string;
  session: { weekday: number; startTimeLocal: string; durationMinutes: number };
  campus: GroupCampus | null;
  /** Their own application page as a whole address, or "" when the site does not know its own. */
  pageUrl: string;
};

const BUTTON = "display:inline-block;padding:10px 18px;border-radius:8px;background:#6a82ff;color:#050810;font-weight:600;text-decoration:none";
const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** When the group meets, as the sentence says it with no comma after the day: "Tuesdays 6pm to 8pm". */
const whenInASentence = (session: WrittenBackFacts["session"]) => groupAnswerWhen(session)?.replace(", ", " ") ?? null;

/** Write back's email: the approved words, the decider's own between them, and the button to their page. */
export function composeWrittenBack(facts: WrittenBackFacts): { subject: string; blocks: Block[] } {
  const group = text(facts.groupName) || "the group you were given";
  const campus = facts.campus ? CAMPUS_LABEL[facts.campus] : null;
  const words = text(facts.words);
  const paragraphs = [
    `<p>${html(writtenBackOpening(first(facts.firstName)))}</p>`,
    ...(words ? [`<p>${html(words)}</p>`] : []),
    `<p>${html(writtenBackStill(group, whenInASentence(facts.session), campus))} ${WRITTEN_BACK_ASK}</p>`,
    ...(facts.pageUrl ? [`<p><a href="${escapeAttr(facts.pageUrl)}" style="${BUTTON}">${OPEN_MY_PAGE}</a></p>`] : []),
  ];
  return { subject: writtenBackSubject(text(facts.courseName)), blocks: [{ id: "written-back", type: "richText", html: paragraphs.join("") }] };
}

// ---------------------------------------------------------------------------
// The test to yourself
// ---------------------------------------------------------------------------

/** The kind, in `emailTests`. */
export const GROUP_ASK_TEST_KIND = "different-group" as const;

/**
 * The values the test draws both emails with: fixed, never a person's, and
 * between them every line each can carry (a room and its campus, and an
 * online group with no name and no length).
 */
const MOVED_SAMPLE: MovedAsAskedFacts = {
  firstName: "Sample",
  groupName: "Sample group",
  session: { weekday: 3, startTimeLocal: "14:00", durationMinutes: 90 },
  where: { kind: "room", room: "Sample room" },
  campus: MAIN_CAMPUSES[0],
  firstSession: "Wed 3 Mar",
};
export const MOVED_AS_ASKED_SAMPLES: readonly MovedAsAskedFacts[] = [
  MOVED_SAMPLE,
  { ...MOVED_SAMPLE, firstName: "", session: { ...MOVED_SAMPLE.session, durationMinutes: 0 }, where: { kind: "online", linkOnPage: false }, campus: null, firstSession: null },
];
export const WRITTEN_BACK_SAMPLE: WrittenBackFacts = {
  firstName: "Sample",
  courseName: "Sample course",
  words: "Sample words from whoever decided.",
  groupName: "Sample group",
  session: MOVED_SAMPLE.session,
  campus: MAIN_CAMPUSES[0],
  pageUrl: `https://example.org${ownApplicationPath("sample-term", "sample-course")}`,
};

/** What both emails say now, drawn with the fixed samples. */
export function groupAskFingerprint(): string {
  const drawn = [GROUP_ASK_TEST_KIND, ...MOVED_AS_ASKED_SAMPLES.map(composeMovedAsAsked), composeWrittenBack(WRITTEN_BACK_SAMPLE)];
  return createHash("sha256").update(JSON.stringify(drawn), "utf8").digest("hex");
}

export function groupAskTestStanding(settings: Pick<IntakeSettingsDoc, "emailTests">): ConfirmationTestStanding {
  const test = settings.emailTests[GROUP_ASK_TEST_KIND];
  if (!test) return { state: "none" };
  return { state: test.wording === groupAskFingerprint() ? "fresh" : "stale", byUid: test.byUid, at: test.at };
}

/** Has somebody tested both emails as they are worded now, for this intake? */
export function groupAskTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  return groupAskTestStanding(settings).state === "fresh";
}
