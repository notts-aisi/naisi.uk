/**
 * WHEN A LINK AN APPLICANT GAVE CAN BE OPENED.
 *
 * Some questions ask for a link: a CV, a repository, a notebook. The site
 * hosts no files, so the answer is an address somewhere else, stored as the
 * text that was typed. `src/components/answers/AnswerLink.tsx` shows that text
 * as text, always, and adds a separate Open button only when this function
 * returns an address.
 *
 * It returns one only for an `http:` or `https:` address that the platform's
 * own parser reads, and the address it returns is the one the parser wrote
 * out, never the typed text. On top of that, so that the button goes where
 * the text a reviewer reads says it goes:
 *
 *  - the text, less white space at either end, begins `http://` or `https://`
 *    in any letter case (so `http:example.org`, which a parser quietly
 *    rewrites, is text);
 *  - it holds no white space, control character or invisible formatting
 *    character inside it (a parser drops tabs and line breaks from the middle
 *    of an address, and a direction mark can make an address read backwards);
 *  - it carries no name or password before the site (`https://a.example@b.example`
 *    goes to `b.example`);
 *  - its site is a name (`example.org`), never a number or a single word, so
 *    a reviewer pressing Open is never sent to their own machine or their own
 *    network (`localhost`, `127.0.0.1`, `192.168.1.1`);
 *  - it is no longer than `MAX_ANSWER_LINK`.
 *
 * Everything else is drawn as text alone: `javascript:`, `data:`, `mailto:`,
 * a path, an address with no scheme, a sentence with an address in it.
 *
 * Pure, with no import.
 */

/** The longest address that gets an Open button. A longer one is text alone. */
export const MAX_ANSWER_LINK = 2000;

/** White space, control characters and the formatting characters that take up no room. */
const HIDDEN_OR_SPACE = /[\s\p{Cc}\p{Cf}\p{Z}]/u;

const SCHEME = /^https?:\/\//i;

/**
 * A site's name as the parser writes it out (lower case, an international
 * name already in its `xn--` form): labels of letters, digits and hyphens,
 * at least two of them, the last beginning with a letter. An address written
 * as a number never ends in a label that begins with a letter.
 */
const SITE_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** The address the Open button goes to, or null when the text gets no button. */
export function answerLinkHref(text: string): string | null {
  const address = text.trim();
  if (address.length === 0 || address.length > MAX_ANSWER_LINK) return null;
  if (!SCHEME.test(address) || HIDDEN_OR_SPACE.test(address)) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (url.hostname.length > 253 || !SITE_NAME.test(url.hostname)) return null;
  return url.href;
}
