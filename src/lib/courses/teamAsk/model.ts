import { couldBeFollowed } from "../followable";
import { ACCESS_TOPIC, TEAM_MESSAGE_LIMITS, TEAM_TOPICS, type TeamTopic } from "@/lib/firestore/courseTeamAsks";
import { ACCESS_REFUSAL, ASK_REFUSAL, REPLY_REFUSAL } from "./words";

/**
 * THE BODIES OF ASK THE TEAM'S ROUTES, read whole before anything else is.
 * Pure: reads nothing.
 *
 *   ask     { topic, words, course?, namedLead? }   a topic the form offers, and
 *                              the message; `course` is the run id an "asked
 *                              again" card's link carried to the form, which the
 *                              send route decides on again (`./course.ts`), and
 *                              `namedLead` whether the form named a lead to the
 *                              person ("Goes to NAISI’s admins and {lead}, who
 *                              leads {course}."): only a true keeps a course, so a
 *                              missing or false one, an older tab's or a made-up
 *                              request's, can only narrow who reads
 *           { topic: "access", words, tellFacilitator? }   the access form's own:
 *                              what would help, and the tick (false unless true).
 *                              An access ask NEVER carries a course: one in its
 *                              body is dropped here, whatever it says, so the
 *                              ask is stored and read exactly as one without
 *   reply   { reply }          one paragraph, no link, up to 600 characters
 *
 * A field a route does not know refuses the body. The message keeps its line
 * breaks and may carry a link (the address of a broken page is the point of
 * "Something's wrong"); it is shown as plain text and never made into one.
 * A reply goes into an email, so it carries no link the site did not build.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function objectBody(raw: unknown, fields: readonly string[]): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) if (!fields.includes(key)) return null;
  return body;
}

export type AskPress =
  | {
      topic: TeamTopic;
      words: string;
      /** The course (its run's id) the card's link carried, as the body's `course` names it, or null: decided on again before anything is stored. */
      cardRunId: string | null;
      /** Whether the form named a lead to the person (the body's `namedLead`, false unless a true): without it no course is kept. */
      cardNamedLead: boolean;
    }
  | { topic: typeof ACCESS_TOPIC; words: string; tellFacilitator: boolean };

/** Longest a run's id may be. */
const MAX_COURSE = 128;

/**
 * The course a body names, or null: a run's id as the form sends one. A value
 * that is not a string is not the form's; a string that could name no run
 * (too long, or holding a "/") is read as no course, which is how the send
 * route handles any course the sender may not name.
 */
function courseOf(value: unknown): { ok: true; runId: string | null } | { ok: false } {
  if (value === undefined || value === null || value === "") return { ok: true, runId: null };
  if (typeof value !== "string") return { ok: false };
  return { ok: true, runId: value.length <= MAX_COURSE && !value.includes("/") && value !== "." && value !== ".." ? value : null };
}

/** What would help, from the access form: needed, up to 2,000 characters, and the tick, off unless a true. Never a course. */
function parseAccessAsk(body: Record<string, unknown>): Parsed<AskPress> {
  if (body.words !== undefined && body.words !== null && typeof body.words !== "string") return { ok: false, error: ASK_REFUSAL.body };
  if (body.tellFacilitator !== undefined && typeof body.tellFacilitator !== "boolean") return { ok: false, error: ASK_REFUSAL.body };
  const words = typeof body.words === "string" ? body.words.replace(/\r\n?/g, "\n").trim() : "";
  if (!words) return { ok: false, error: ACCESS_REFUSAL.empty };
  if (words.length > TEAM_MESSAGE_LIMITS.words) return { ok: false, error: ACCESS_REFUSAL.long };
  // `body.course` and `body.namedLead` are never read: an access ask reaches admins alone, whatever the body says.
  return { ok: true, value: { topic: ACCESS_TOPIC, words, tellFacilitator: body.tellFacilitator === true } };
}

/** A message to the team: which topic, the words and the course a card named; or the access form's ask. */
export function parseAsk(raw: unknown): Parsed<AskPress> {
  const body = objectBody(raw, ["topic", "words", "tellFacilitator", "course", "namedLead"]);
  if (!body) return { ok: false, error: ASK_REFUSAL.body };
  if (body.topic === undefined || body.topic === null || body.topic === "") return { ok: false, error: ASK_REFUSAL.chooseFirst };
  if (body.topic === ACCESS_TOPIC) return parseAccessAsk(body);
  // The tick belongs to the access form alone.
  if (body.tellFacilitator !== undefined) return { ok: false, error: ASK_REFUSAL.body };
  if (typeof body.topic !== "string" || !(TEAM_TOPICS as readonly string[]).includes(body.topic)) {
    return { ok: false, error: ASK_REFUSAL.notOffered };
  }
  if (body.words !== undefined && body.words !== null && typeof body.words !== "string") return { ok: false, error: ASK_REFUSAL.body };
  const named = courseOf(body.course);
  if (!named.ok) return { ok: false, error: ASK_REFUSAL.body };
  if (body.namedLead !== undefined && body.namedLead !== null && typeof body.namedLead !== "boolean") return { ok: false, error: ASK_REFUSAL.body };
  const words = typeof body.words === "string" ? body.words.replace(/\r\n?/g, "\n").trim() : "";
  if (!words) return { ok: false, error: ASK_REFUSAL.empty };
  if (words.length > TEAM_MESSAGE_LIMITS.words) return { ok: false, error: ASK_REFUSAL.long };
  return { ok: true, value: { topic: body.topic as TeamTopic, words, cardRunId: named.runId, cardNamedLead: body.namedLead === true } };
}

/** A reply: needed, one paragraph, no link, capped. */
export function parseReply(raw: unknown): Parsed<{ reply: string }> {
  const body = objectBody(raw, ["reply"]);
  if (!body) return { ok: false, error: REPLY_REFUSAL.body };
  if (body.reply === undefined || body.reply === null || typeof body.reply !== "string" || body.reply.trim() === "") {
    return { ok: false, error: REPLY_REFUSAL.empty };
  }
  const reply = body.reply.trim();
  if (/[\r\n]/.test(reply)) return { ok: false, error: REPLY_REFUSAL.paragraph };
  if (reply.length > TEAM_MESSAGE_LIMITS.reply) return { ok: false, error: REPLY_REFUSAL.long };
  if (couldBeFollowed(reply)) return { ok: false, error: REPLY_REFUSAL.link };
  return { ok: true, value: { reply: reply.replace(/\s+/g, " ") } };
}
