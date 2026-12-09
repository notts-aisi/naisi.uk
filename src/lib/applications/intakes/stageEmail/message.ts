import { plainOutcomeText } from "../apply/outcome";
import {
  BODY_NOT_READ,
  MESSAGE_TOO_LONG,
  NEEDS_A_MESSAGE,
  NEEDS_A_SUBJECT,
  STAGE_EMAIL_LIMITS,
  SUBJECT_TOO_LONG,
  unknownFillIn,
} from "./model";

/**
 * THE WORDS A DECIDER WRITES, read before anything is read or sent.
 *
 * A subject and a message, plain text. Two things are filled in for each
 * person and only these two: `{first name}` and `{link to their application}`.
 * Any other `{…}` is refused, in a sentence that names it, before a test or a
 * send. A message with no link is allowed. A subject or a message that is
 * empty is refused. Both are cut nowhere: one that is too long is refused,
 * so nobody sends words they did not see.
 *
 * Pure.
 */

export type StageWords = { subject: string; body: string };
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const FIRST_NAME = "first name";
const LINK = "link to their application";

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const squash = (inside: string) => inside.trim().replace(/\s+/g, " ").toLowerCase();

/** The first `{…}` that is not one of the two fill-ins, as it was written, or null. */
export function unknownFillInIn(text: string): string | null {
  // A run of braces round something, or a brace on its own. Only a single pair round exactly one of the two names is one of ours.
  for (const match of text.matchAll(/\{+[^{}]*\}+|[{}]/g)) {
    const found = match[0];
    const single = /^\{[^{}]*\}$/.test(found);
    const inside = single ? squash(found.slice(1, -1)) : "";
    if (!single || (inside !== FIRST_NAME && inside !== LINK)) return found;
  }
  return null;
}

/** Plain text in, plain words out: control characters dropped, line breaks kept as `\n`. */
function plain(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  return plainOutcomeText(v.replace(/\r\n?/g, "\n"), max + 1).trim();
}

/** The subject and message a browser sent. */
export function parseWords(body: unknown): Parsed<StageWords> {
  if (!isRecord(body)) return { ok: false, error: BODY_NOT_READ };
  // A subject is one line: every run of white space, line breaks included, is one space, BEFORE the limit (so
  // nothing after a long run is cut away), the fingerprint and the store.
  const subject = plain(typeof body.subject === "string" ? body.subject.replace(/\s+/g, " ") : body.subject, STAGE_EMAIL_LIMITS.subject);
  const message = plain(body.body, STAGE_EMAIL_LIMITS.body);
  if (subject === null || message === null) return { ok: false, error: BODY_NOT_READ };
  if (!subject) return { ok: false, error: NEEDS_A_SUBJECT };
  if (!message) return { ok: false, error: NEEDS_A_MESSAGE };
  if (subject.length > STAGE_EMAIL_LIMITS.subject) return { ok: false, error: SUBJECT_TOO_LONG };
  if (message.length > STAGE_EMAIL_LIMITS.body) return { ok: false, error: MESSAGE_TOO_LONG };
  const unknown = unknownFillInIn(subject) ?? unknownFillInIn(message);
  if (unknown) return { ok: false, error: unknownFillIn(unknown) };
  return { ok: true, value: { subject, body: message } };
}

/**
 * A person's name as it goes into a SUBJECT: the same cleaning the subject itself gets (every run of white space,
 * line breaks included, is one space, control characters are dropped), so a name never carries a line break into a
 * header, whatever the mail library does after it.
 */
export function subjectSafeName(name: string): string {
  return plainOutcomeText(name.replace(/\s+/g, " "), 60).trim() || "there";
}

/** What one person's words say: their first name and their own link put where they were asked for. */
export function fillIn(text: string, person: { firstName: string; link: string }): string {
  return text.replace(/\{[^{}]*\}/g, (found) => {
    const inside = squash(found.slice(1, -1));
    if (inside === FIRST_NAME) return person.firstName;
    if (inside === LINK) return person.link;
    // A fill-in nobody may use is never reached (it is refused before), and is left as written, never guessed at.
    return found;
  });
}
