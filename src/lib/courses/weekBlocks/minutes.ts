import { WEEK_BLOCK_LIMITS as L } from "./limits";

/**
 * MINUTES AS NUMBERS, AND THE TIME A BLOCK SAYS IN WORDS. A block that takes
 * a person time may carry `minutes`, a whole number from 0 to the cap
 * (`maxBlockMinutes`), and some kinds also carry a time in words (`time`: a
 * source's "22 minutes", a pack's, a section's "About 40 minutes", Before the
 * session's). The two say one thing, and these functions keep them saying it:
 *
 *  - `minutesInTime` reads a time in words as a whole number of minutes, when
 *    it says one ("22 minutes", "About 20 minutes", "1 hour", "About 2¼
 *    hours"), and gives null for a range, a time with words around it, or
 *    anything else ("15 to 35 minutes", "About 70 minutes, plus your
 *    forecast", "An hour or more");
 *  - `aboutMinutesWords` is the house's words for a number of minutes
 *    ("About 20 minutes", "About 1 hour 30 minutes");
 *  - `timeTextFor` is the time a block's words say once it carries minutes:
 *    its own words while they already say that number, the house's words
 *    otherwise, and its own words when it carries none;
 *  - `timeWordsKeeping` is the same for a section's time (and Before the
 *    session's), keeping every word that is not the time ("200 to 300
 *    words, about 45 minutes").
 *
 * The Markdown never carries minutes as words: a block's minutes are a mark
 * beside its id ("{20 min}", `markdownRead.ts` and `markdownWrite.ts`).
 *
 * Pure, with nothing but the caps: the week model imports it, so it imports
 * nothing that model does not.
 */

/** "30 minutes", "1 minute": a number of minutes in words (a task's Settings line, the house's words). */
export function minutesWritten(minutes: number): string {
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

const FRACTIONS: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75 };

/** A number of hours as written ("2", "2¼", "½", "1.5"), or null. */
function hoursIn(text: string): number | null {
  const found = /^(\d{1,2}(?:\.\d{1,2})?)?([¼½¾])?$/.exec(text);
  if (!found || (!found[1] && !found[2])) return null;
  if (found[1]?.includes(".") && found[2]) return null;
  return Number(found[1] ?? 0) + (found[2] ? FRACTIONS[found[2]] : 0);
}

/**
 * A time in words as a whole number of minutes, or null when it does not say
 * exactly one: "22 minutes", "About 20 minutes", "45 mins", "1 hour", "About
 * 2 hours", "2¼ hours", "1 hour 30 minutes", "an hour", "half an hour". A
 * range, a time with anything else beside it, or more than the cap, is null.
 */
export function minutesInTime(text: string): number | null {
  const time = text
    .trim()
    .toLowerCase()
    .replace(/^about\s+/, "")
    .replace(/\s+/g, " ");
  let minutes: number | null = null;
  const plainMinutes = /^(\d{1,3}) ?(?:minutes?|mins?)$/.exec(time);
  const hoursAndMinutes = /^(\d{1,2}) ?(?:hours?|hrs?),? (?:and )?(\d{1,2}) ?(?:minutes?|mins?)$/.exec(time);
  const hours = /^(\S+?) ?(?:hours?|hrs?)$/.exec(time);
  if (plainMinutes) minutes = Number(plainMinutes[1]);
  else if (hoursAndMinutes) minutes = Number(hoursAndMinutes[1]) * 60 + Number(hoursAndMinutes[2]);
  else if (time === "an hour") minutes = 60;
  else if (time === "half an hour") minutes = 30;
  else if (hours) {
    const count = hoursIn(hours[1]);
    minutes = count === null ? null : count * 60;
  }
  if (minutes === null || !Number.isInteger(minutes) || minutes < 0 || minutes > L.maxBlockMinutes) return null;
  return minutes;
}

/** "About 20 minutes", "About 1 hour", "About 1 hour 30 minutes", "About 2 hours"; "0 minutes" for none. */
export function aboutMinutesWords(minutes: number): string {
  if (minutes === 0) return "0 minutes";
  if (minutes < 60) return `About ${minutesWritten(minutes)}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `About ${hours} ${hours === 1 ? "hour" : "hours"}${rest > 0 ? ` ${minutesWritten(rest)}` : ""}`;
}

/**
 * The time a block's words say: `written` while it carries no minutes, or
 * while `written` already says that many (the author's "22 minutes" stays as
 * written); the house's words for its minutes otherwise. A block given 0
 * minutes says no time at all ("", never "0 minutes"): its 0 still counts as
 * minutes set for the week's check that every block has some.
 */
export function timeTextFor(minutes: number | null | undefined, written: string): string {
  if (minutes === null || minutes === undefined) return written;
  if (minutes === 0) return "";
  return minutesInTime(written) === minutes ? written : aboutMinutesWords(minutes);
}

/**
 * The time a phrase of words says, wherever it sits in a longer time ("200 to
 * 300 words, about 30 minutes", "About 70 minutes, plus your forecast", "20
 * to 30 minutes", "An hour or more"): a number, perhaps a range, then a unit
 * of minutes or hours, perhaps with the minutes after the hours.
 */
const TIME_PHRASE =
  /(?:\b(?:about|nearly|around|roughly|under|over|at least|up to|less than|more than)\s+)?(?:\d[\d.,]*[¼½¾]?|[¼½¾]|\bhalf an\b|\ban?\b|\bone\b|\btwo\b|\bthree\b)(?:\s*(?:to|or|-|\u2013)\s*\d[\d.,]*[¼½¾]?)?\s*(?:minutes?|mins?|hours?|hrs?)\b(?:,?\s*(?:and\s+)?\d{1,2}\s*(?:minutes?|mins?)\b)?/i;

/** A word range as a section's time writes it ("200 to 300 words"). */
const WORD_RANGE = "\\d+\\s*(?:to|-|\\u2013)\\s*\\d+\\s*words";
const RANGE_FIRST = new RegExp(`^(${WORD_RANGE})(?:(\\s*[,;·]\\s*)(.*))?$`, "i");
const RANGE_LAST = new RegExp(`^(.*?)(\\s*[,;·]\\s*)(${WORD_RANGE})$`, "i");

/**
 * A time in words that is ONE SIMPLE TIME, which the house's words can stand
 * in for whole: nothing, or one phrase that says a time ("About 30 minutes",
 * "20 to 30 minutes", "1 hour 30 minutes"), with perhaps a word range before
 * or after it ("200 to 300 words, about 30 minutes"). Null for anything else
 * ("30 minutes reading, 15 minutes writing", "An hour or more", "About 70
 * minutes, plus your forecast", "Ten minutes"): such words are the author's,
 * and stay exactly as written.
 */
export function simpleTime(written: string): { range: string; rangeFirst: boolean; join: string; time: string } | null {
  const text = written.trim();
  let range = "";
  let rangeFirst = false;
  let join = "";
  let time = text;
  const first = RANGE_FIRST.exec(text);
  const last = first ? null : RANGE_LAST.exec(text);
  if (first) {
    [range, join, time] = [first[1], first[2] ?? "", first[3] ?? ""];
    rangeFirst = true;
  } else if (last) {
    [time, join, range] = [last[1], last[2], last[3]];
  }
  if (time === "") return { range, rangeFirst, join, time };
  const found = TIME_PHRASE.exec(time);
  return found && found.index === 0 && found[0] === time ? { range, rangeFirst, join, time } : null;
}

/** Whether words say a number of minutes as their one simple time (`simpleTime`): what a section or Before the session settled says. */
export function saysMinutes(written: string, minutes: number | null): boolean {
  const shape = simpleTime(written);
  return minutes !== null && shape !== null && shape.time !== "" && minutesInTime(shape.time) === minutes;
}

/**
 * A SECTION'S (OR BEFORE THE SESSION'S) TIME IN WORDS ONCE IT CARRIES
 * MINUTES, only where its words are one simple time (`simpleTime`): its own
 * words while they already say that number; otherwise the house's words in
 * place of the time, a word range kept beside them ("200 to 300 words,
 * about 45 minutes", "250 to 350 words, about 45 minutes"). Words that are
 * anything else stay exactly as written: the section's minutes still add up
 * for every reader that asks for the number. Adding up to 0, it says no time
 * at all: the time is taken out and a word range beside it kept alone ("200
 * to 300 words"), never "0 minutes".
 */
export function timeWordsKeeping(minutes: number | null | undefined, written: string): string {
  if (minutes === null || minutes === undefined) return written;
  const shape = simpleTime(written);
  if (!shape) return written;
  if (minutes === 0) return shape.range;
  if (shape.time && minutesInTime(shape.time) === minutes) return written;
  const house = aboutMinutesWords(minutes);
  if (!shape.range) return house;
  return shape.rangeFirst ? `${shape.range}${shape.join || ", "}${lowerFirst(house)}` : `${house}${shape.join}${shape.range}`;
}

function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/** A stored `minutes`: a whole number from 0 to the cap, or null for none (or one that cannot be trusted). */
export function readMinutes(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= L.maxBlockMinutes ? value : null;
}

/**
 * The `minutes` key as the read side writes it on the kinds where it is new:
 * `{ minutes }` for a number, and no key at all for none, so a block stored
 * before minutes existed reads back exactly as it was stored.
 */
export function minutesKey(value: unknown): { minutes?: number } {
  const minutes = readMinutes(value);
  return minutes === null ? {} : { minutes };
}
