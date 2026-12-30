import { ACCEPT_THIS_GROUP, DECLINE_THE_PLACE, DIFFERENT_GROUP, GROUP_READY } from "@/lib/applications/intakes/apply/outcome";
import { ownApplicationPath } from "@/lib/applications/intakes/apply/groupAnswer";
import type { Block } from "@/lib/firestore/newsletterBlocks";
import { MAIN_CAMPUSES, type GroupCampus } from "../campus";
import { CAMPUS_LABEL } from "../campusWords";
import { clockWords } from "../facilitatingEmail";
import { placementRefusal, typed, type NoFirstSession, type PlacementWhere } from "../placementEmail";

/**
 * THE GROUP EMAIL THAT TAKES AN ANSWER, every word of it in this one place:
 * the email Send groups writes for somebody who accepted an offer that named
 * no group (the one choice: `groupEmailFor` in `./choose.ts`), its push, the
 * sentences a press is refused with for want of a day to answer by, and the
 * fixed values its test is fingerprinted with.
 *
 * WHAT IT SAYS: their group, when it meets ("Wednesdays, 2pm to 3:30pm"), where
 * (the room and its campus, or "Online", never a link), its first session,
 * the day to answer by, and three choices, each a button that opens the
 * person's own application page and records nothing when followed, so a mail
 * scanner that opens every link answers for nobody. Then one line that their
 * place is safe if they ask for a different group, and the sign-off.
 *
 * WHAT IT DOES NOT CARRY: a note written for one person, or "Can you make
 * this time?" with its buttons. Its own three choices are the question.
 *
 * FIXED WORDS, NOT AN EMAIL DESIGNS TEMPLATE: nobody edits them on the site.
 * Each value a person typed (a group's name, a room, a course's name, a first
 * name) goes in as text through the placement email's own door (`typed`):
 * one line, escaped, no curly bracket. So a change of words here is a deploy,
 * and the fingerprint the test to yourself is held to
 * (`groupAnswerFingerprint` in `../allocationPublish.ts`, taken over
 * `GROUP_ANSWER_SAMPLES`, the push and the page's address) changes with it.
 *
 * Pure, so the plan, its preview, its test and a suite write the same email.
 */

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

/** "Your group for {course}". */
export const groupAnswerSubject = (course: string) => `Your group for ${course}`;
/** The greeting: "Hi {first name},", or "Hi there," with no name. */
export const groupAnswerGreeting = (firstName: string) => `Hi ${firstName || "there"},`;
export const GROUP_ANSWER_FIRST = "Thank you for accepting your place. This is your group:";
/** The box's line of where, for a group that meets online. Never a link. */
export const GROUP_ANSWER_ONLINE = "Online";
/** "{room}, {campus} campus", "{campus} campus" or "{room}". */
export const groupAnswerWhere = (room: string, campus: string) => (room && campus ? `${room}, ${campus} campus` : campus ? `${campus} campus` : room);
/** "First session: {day}". */
export const groupAnswerFirstSession = (day: string) => `First session: ${day}`;
/** "Please answer by {day}.", in bold. */
export const groupAnswerBy = (day: string) => `Please answer by ${day}.`;
/** The three choices: the person's own page says the same words (`ACCEPT_THIS_GROUP` and the rest, written once). */
export const GROUP_ANSWER_ACCEPT = ACCEPT_THIS_GROUP;
export const GROUP_ANSWER_DIFFERENT = DIFFERENT_GROUP;
export const GROUP_ANSWER_DECLINE = DECLINE_THE_PLACE;
export const GROUP_ANSWER_SAFE = "If you ask for a different group, your place is safe while we sort it out. Declining gives your place back.";
export const GROUP_ANSWER_SIGN_OFF = "NAISI";

/** The push that mirrors the email, to their own application page: the heading that page draws. */
export const GROUP_ANSWER_PUSH_TITLE = GROUP_READY;
/** "{course}: {group}. The details are in your email. Please answer by {day}." */
export const groupAnswerPushBody = (course: string, group: string, day: string) =>
  `${course}: ${group}. The details are in your email. Please answer by ${day}.`;

/**
 * The person's own application page on the intake, where every choice in the email and its push lead: the page's
 * own one address (`ownApplicationPath`), so the page and the email cannot come to name two.
 */
export const groupAnswerPagePath = ownApplicationPath;

// ---------------------------------------------------------------------------
// The email
// ---------------------------------------------------------------------------

export type GroupAnswerFacts = {
  /** Their first name. Empty greets them as "there". */
  firstName: string;
  /** The course, as the group's other emails name it. */
  courseName: string;
  /** The group's name, or null when it has none. */
  groupName: string | null;
  /** Its weekly session: a London weekday (0 is Sunday), a wall clock "18:00", and a length in minutes. */
  session: { weekday: number; startTimeLocal: string; durationMinutes: number };
  /** Where it meets each week (`placementWhere`): a room, online, or a room whose text is not printed. Never an address. */
  where: PlacementWhere | null;
  campus: GroupCampus | null;
  /** "Wed 3 Mar": its first session, or its next once it has met. Null when none can be dated. */
  firstSession: string | null;
  /** "Thu 25 Feb": the day to answer by. Null: no day chosen yet, and no email is written. */
  replyBy: string | null;
  /** Their application page as a whole address, or "" when the site does not know its own. */
  pageUrl: string;
};

/** Why the email could not be written. Each but a missing day has a sentence in `groupAnswerRefusal`. */
export type GroupAnswerProblem =
  | { kind: "no-group-name" }
  | { kind: "no-first-session" }
  | { kind: "no-site-address" }
  /** No day to answer by was handed over: never a refusal of the plan, since the day is chosen at the press. */
  | { kind: "no-reply-by" };

export type ComposedGroupAnswer = { ok: true; subject: string; blocks: Block[] } | { ok: false; problems: GroupAnswerProblem[] };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Wednesdays, 2pm to 3:30pm", or "Wednesdays, 2pm" with no length; null while it has no day or time. */
export function groupAnswerWhen(session: GroupAnswerFacts["session"]): string | null {
  const day = WEEKDAYS[session.weekday];
  const start = clockWords(session.startTimeLocal);
  if (!day || !start) return null;
  const minutes = session.durationMinutes;
  if (!Number.isInteger(minutes) || minutes <= 0) return `${day}s, ${start}`;
  const [hour, minute] = session.startTimeLocal.split(":").map(Number);
  const end = (hour * 60 + minute + minutes) % (24 * 60);
  const until = clockWords(`${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`);
  return until ? `${day}s, ${start} to ${until}` : `${day}s, ${start}`;
}

/** The box's line of where: "Online", the room and its campus, either alone, or null with neither. Never a link. */
export function groupAnswerWhereLine(where: PlacementWhere | null, campus: GroupCampus | null): string | null {
  if (campus === "online" || where?.kind === "online") return GROUP_ANSWER_ONLINE;
  const room = where?.kind === "room" ? (typed(where.room)?.text ?? "") : "";
  const line = groupAnswerWhere(room, campus ? CAMPUS_LABEL[campus] : "");
  return line || null;
}

const PRIMARY = "display:inline-block;padding:10px 18px;border-radius:8px;background:#6a82ff;color:#050810;font-weight:600;text-decoration:none";
const SECONDARY = "display:inline-block;padding:10px 18px;border-radius:8px;background:transparent;color:#6a82ff;border:1px solid #6a82ff;font-weight:600;text-decoration:none";

/** A value as HTML, or "" for nothing. */
const html = (value: string | null | undefined): string => typed(value)?.html ?? "";
/** A value as plain text, or "". */
const text = (value: string | null | undefined): string => typed(value)?.text ?? "";
const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * The email, or why it cannot be written: a group with no name, no first
 * session to name (its calendar cannot date one, or it has no day and time),
 * a site that does not know its own address (the buttons would lead
 * nowhere), or no day to answer by.
 */
export function composeGroupAnswerEmail(facts: GroupAnswerFacts): ComposedGroupAnswer {
  const problems: GroupAnswerProblem[] = [];
  const group = text(facts.groupName);
  const when = groupAnswerWhen(facts.session);
  if (!group) problems.push({ kind: "no-group-name" });
  if (!facts.firstSession || !when) problems.push({ kind: "no-first-session" });
  if (!facts.pageUrl) problems.push({ kind: "no-site-address" });
  if (!facts.replyBy) problems.push({ kind: "no-reply-by" });
  if (problems.length > 0) return { ok: false, problems };

  const where = groupAnswerWhereLine(facts.where, facts.campus);
  const box = [`<strong>${html(group)}</strong>`, html(when), ...(where ? [html(where)] : []), html(groupAnswerFirstSession(facts.firstSession ?? ""))];
  const href = escapeAttr(facts.pageUrl);
  const button = (label: string, style: string) => `<p><a href="${href}" style="${style}">${label}</a></p>`;
  const paragraphs = [
    `<p>${html(groupAnswerGreeting(text(facts.firstName).split(" ")[0] ?? ""))}</p>`,
    `<p>${GROUP_ANSWER_FIRST}</p>`,
    `<p>${box.join("<br />")}</p>`,
    `<p><strong>${html(groupAnswerBy(facts.replyBy ?? ""))}</strong></p>`,
    button(GROUP_ANSWER_ACCEPT, PRIMARY),
    button(GROUP_ANSWER_DIFFERENT, SECONDARY),
    button(GROUP_ANSWER_DECLINE, SECONDARY),
    `<p>${GROUP_ANSWER_SAFE}</p>`,
    `<p>${GROUP_ANSWER_SIGN_OFF}</p>`,
  ];
  return {
    ok: true,
    subject: groupAnswerSubject(text(facts.courseName)),
    blocks: [{ id: "group-answer", type: "richText", html: paragraphs.join("") }],
  };
}

/**
 * The values the fingerprint draws the email with: fixed, never a person's,
 * and between them every line the email can carry. The first has a name, a
 * room and its campus, and a length ("Hi {name},", "{room}, {campus} campus",
 * "{Weekdays}, {start} to {end}"); the second meets online with no name and
 * no length ("Hi there,", "Online", "{Weekdays}, {start}"); the third has a
 * campus and no room ("{campus} campus"); the fourth a room and no campus.
 */
const SAMPLE: GroupAnswerFacts = {
  firstName: "Sample",
  courseName: "Sample course",
  groupName: "Sample group",
  session: { weekday: 2, startTimeLocal: "10:00", durationMinutes: 90 },
  where: { kind: "room", room: "Sample room" },
  // A campus that is not online, so the room's line carries both; never spelled here (the campus module's alone).
  campus: MAIN_CAMPUSES[0],
  firstSession: "Tue 2 Mar",
  replyBy: "Thu 25 Feb",
  // Drawn from the page's one address, so a change of that address changes the fingerprint as a change of words does.
  pageUrl: `https://example.org${groupAnswerPagePath("sample-term", "sample-course")}`,
};
export const GROUP_ANSWER_SAMPLES: readonly GroupAnswerFacts[] = [
  SAMPLE,
  { ...SAMPLE, firstName: "", session: { ...SAMPLE.session, durationMinutes: 0 }, where: { kind: "online", linkOnPage: false }, campus: null },
  { ...SAMPLE, where: null },
  { ...SAMPLE, campus: null },
];
/** The push the fingerprint draws, with the first sample's values. */
export const GROUP_ANSWER_PUSH_SAMPLE = {
  title: GROUP_ANSWER_PUSH_TITLE,
  body: groupAnswerPushBody(SAMPLE.courseName, SAMPLE.groupName ?? "", SAMPLE.replyBy ?? ""),
  url: groupAnswerPagePath("sample-term", "sample-course"),
};

// ---------------------------------------------------------------------------
// What stops a press
// ---------------------------------------------------------------------------

/** One group whose people cannot be sent this email, and why. */
export type RefusedAnswerGroup = {
  /** The group's name, or "" when it has none. */
  name: string;
  problems: GroupAnswerProblem[];
  /** Set when `problems` holds `no-first-session`. */
  noFirstSession?: NoFirstSession;
};

/**
 * The sentences a press is refused with when this email cannot be written for
 * a group, one to each kind of problem. A group with no name and one with no
 * first session are refused in the very sentences the group's other email
 * (`placementRefusal`) says them in, week 1's among them, so whoever presses
 * reads one sentence about one thing whichever email it was. A missing day to
 * answer by is never one: the day is chosen at the press (`answerDayRefusal`).
 */
export function groupAnswerRefusal(groups: readonly RefusedAnswerGroup[]): string[] {
  type Shared = Extract<GroupAnswerProblem, { kind: "no-group-name" | "no-first-session" }>;
  const shared = groups.flatMap((group) => {
    const problems = group.problems.filter((problem): problem is Shared => problem.kind === "no-group-name" || problem.kind === "no-first-session");
    return problems.length > 0 ? [{ name: group.name, problems, ...(group.noFirstSession ? { noFirstSession: group.noFirstSession } : {}) }] : [];
  });
  const said = placementRefusal(shared);
  if (groups.some((group) => group.problems.some((problem) => problem.kind === "no-site-address"))) {
    said.push("This copy of the site doesn’t know its own address, so the buttons in the email that asks people to accept their group would lead nowhere.");
  }
  return said;
}

/**
 * A press or a test that would ask somebody to accept their group, refused
 * for want of a day to answer by: none chosen, or one already gone. Written
 * as every sentence that stops a press is ("…, then publish again."), so
 * `refusalFor` says it to whoever presses Send groups ("…, then send groups
 * again."); an admin and the intake's lead both choose the day in the
 * dialog.
 */
export function answerDayRefusal(day: "missing" | "past", what: "press" | "test"): string {
  const opening = what === "press" ? "Nobody was emailed." : "No test was sent.";
  const fix = day === "missing" ? "Choose the day people answer by" : "Choose a day to answer by that is today or later";
  return `${opening} ${fix}, then publish again.`;
}
