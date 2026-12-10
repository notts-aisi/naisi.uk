import { answerLinks } from "@/lib/answers/answerLink";
import { countAnswerWords, wordFit } from "@/lib/answers/wordRange";
import { own } from "../../keys";
import type { FormQuestion } from "../formModel";
import { APPLY_LIMITS, type AnswerValue } from "./model";

/**
 * WHAT AN ANSWER IS, AND WHAT IS WRONG WITH ONE. One module, read by the
 * routes that save and send and by the screen that draws the questions, so a
 * box can never say an answer is fine that the server then refuses.
 *
 * Pure.
 */

/** What cleaning an answer found. `value` null is "no answer": the saved one is removed. */
export type Cleaned = { ok: true; value: AnswerValue | null } | { ok: false; error: string };

export const NOT_THAT_KIND = "That answer isn’t the kind this question takes.";
export const NOT_AN_OPTION = "That isn’t one of the options.";
export const TOO_LONG = "That answer is too long to keep.";
export const NOT_A_LINK = "This question asks for a link, and that isn’t one. Give a full address that starts with https://.";
export const NOT_A_GOOGLE_LINK =
  "Give a Google Drive or Google Docs link, starting https://drive.google.com or https://docs.google.com.";
export const GRID_IS_THE_WEEK = "The availability grid is answered on the time step.";

/**
 * Whether a written answer is a link as the site draws one: up to five full addresses, each of which
 * `answerLinks` (the reader's own screen) would give an Open button. What passes here is exactly what
 * gets a button there.
 */
export function isLinkAnswer(text: string): boolean {
  const read = answerLinks(text);
  return read.kind === "links" && read.lines.every((line) => line.target !== null);
}

/** The two sites a "Google Drive or Docs links only" question accepts, and no others. */
const GOOGLE_HOSTS: readonly string[] = ["drive.google.com", "docs.google.com"];

/** Whether an address is `https://` and its site is exactly one of Google's two, with no userinfo and no port. */
function isGoogleDriveAddress(address: string): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "" && GOOGLE_HOSTS.includes(url.hostname);
}

/**
 * What is wrong with a written answer to a LINK question of a per-course application, or null. Stricter than
 * `isLinkAnswer` above, which is kept as it was and still accepts `http://`: every address has to start
 * `https://`. And when the question is set to Google Drive or Docs links only, every address has to be on
 * `drive.google.com` or `docs.google.com` and no other site, whatever else is wrong with it.
 */
export function linkProblem(question: { googleOnly?: boolean }, text: string): string | null {
  const read = answerLinks(text, { httpsOnly: true });
  const googleOnly = question.googleOnly === true;
  const wrong = googleOnly ? NOT_A_GOOGLE_LINK : NOT_A_LINK;
  if (read.kind !== "links") return wrong;
  for (const line of read.lines) {
    if (line.target === null) return wrong;
    if (googleOnly && !isGoogleDriveAddress(line.target.href)) return wrong;
    // No port at all, the default one included: the typed text is read, since the parser drops `:443` from the address.
    if (googleOnly && /^https:\/\/[^/?#]*:/i.test(line.text.replace(/[,;]+$/, ""))) return wrong;
  }
  return null;
}

/** Line breaks as `\n`, and no control character but a tab or a line break. */
function plain(text: string): string {
  let out = "";
  for (const ch of text.replace(/\r\n?/g, "\n")) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || (code >= 0x20 && code !== 0x7f && !(code >= 0x80 && code <= 0x9f))) out += ch;
  }
  return out;
}

/**
 * A request's answer to one question, read as the question's type takes it.
 * Writing and a link are trimmed and held to their limits; one choice has to
 * be one of the options, and several choices a list of them. Empty is no
 * answer. The grid is never answered here: it is the person's week.
 */
export function cleanAnswer(question: FormQuestion, raw: unknown): Cleaned {
  switch (question.type) {
    case "short":
    case "long":
    case "link": {
      if (raw === null || raw === undefined) return { ok: true, value: null };
      if (typeof raw !== "string") return { ok: false, error: NOT_THAT_KIND };
      const text = plain(raw).trim();
      const max =
        question.type === "short" ? APPLY_LIMITS.shortChars : question.type === "long" ? APPLY_LIMITS.longChars : APPLY_LIMITS.linkChars;
      if (text.length > max) return { ok: false, error: TOO_LONG };
      if (question.type === "link" && text !== "") {
        const problem = linkProblem(question, text);
        if (problem) return { ok: false, error: problem };
      }
      return { ok: true, value: text === "" ? null : text };
    }
    case "choice": {
      if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
      if (typeof raw !== "string") return { ok: false, error: NOT_THAT_KIND };
      return question.options.includes(raw) ? { ok: true, value: raw } : { ok: false, error: NOT_AN_OPTION };
    }
    case "multi": {
      if (raw === null || raw === undefined) return { ok: true, value: null };
      if (!Array.isArray(raw)) return { ok: false, error: NOT_THAT_KIND };
      const chosen: string[] = [];
      for (const item of raw) {
        if (typeof item !== "string") return { ok: false, error: NOT_THAT_KIND };
        if (!question.options.includes(item)) return { ok: false, error: NOT_AN_OPTION };
        if (!chosen.includes(item)) chosen.push(item);
      }
      // In the order the question lists them, so the same choices are the same answer.
      const ordered = question.options.filter((option) => chosen.includes(option));
      return { ok: true, value: ordered.length > 0 ? ordered : null };
    }
    case "grid":
      return { ok: false, error: GRID_IS_THE_WEEK };
  }
}

export const REQUIRED = "This question needs an answer.";

/** A count with its thousands marked, the same on the server and in the browser. */
const GROUPED = new Intl.NumberFormat("en-GB");

/** Whether a stored value is an answer at all. */
export function isAnswered(value: AnswerValue | undefined | null): boolean {
  if (value === undefined || value === null) return false;
  return Array.isArray(value) ? value.length > 0 : value.trim() !== "";
}

/**
 * What is wrong with this answer to this question, as one sentence, or null.
 * A question left blank is wrong only when it is required; anything written is
 * held to its type and, for writing, to its word range. The same check the
 * form shows beside a box and the send runs on the stored answer.
 */
export function questionProblem(question: FormQuestion, value: AnswerValue | undefined | null): string | null {
  if (question.type === "grid") return null;
  if (!isAnswered(value)) return question.required ? REQUIRED : null;
  switch (question.type) {
    case "short":
    case "long": {
      if (typeof value !== "string") return NOT_THAT_KIND;
      const count = countAnswerWords(value);
      if (question.minWords !== null && count < question.minWords) {
        return `This needs at least ${GROUPED.format(question.minWords)} words. It has ${GROUPED.format(count)}.`;
      }
      if (question.maxWords !== null && count > question.maxWords) {
        return `This can be at most ${GROUPED.format(question.maxWords)} words. It has ${GROUPED.format(count)}.`;
      }
      return null;
    }
    case "link":
      if (typeof value !== "string") return NOT_THAT_KIND;
      return linkProblem(question, value.trim());
    case "choice":
      return typeof value === "string" && question.options.includes(value) ? null : NOT_AN_OPTION;
    case "multi":
      return Array.isArray(value) && value.every((item) => question.options.includes(item)) ? null : NOT_AN_OPTION;
  }
}

/**
 * WHAT TO SHOW BENEATH A BOX, AS SOMEBODY TYPES. Once a send has been tried every
 * problem shows. Before that a blank required answer says nothing, and writing
 * that is still short says nothing red: the word meter beside the box is what
 * shows while a person is on their way to the minimum. "Too many words" may
 * show at once, and so may an answer that is not of the question's type.
 */
export function problemToShow(question: FormQuestion, value: AnswerValue | undefined | null, attempted: boolean): string | null {
  const message = questionProblem(question, value);
  if (!message) return null;
  if (attempted) return message;
  if (message === REQUIRED) return null;
  if ((question.type === "short" || question.type === "long") && typeof value === "string" && wordFit(value, question).fit !== "over") return null;
  return message;
}

/** One answer out of a map by the question's own key. */
export function valueIn(map: Readonly<Record<string, AnswerValue>> | null | undefined, questionId: string): AnswerValue | undefined {
  return own(map, questionId);
}
