/**
 * WHEN A LINK AN APPLICANT GAVE CAN BE OPENED.
 *
 * Some questions ask for a link: a CV, a repository, a notebook, "your
 * LinkedIn and/or GitHub". The site hosts no files, so the answer is an
 * address somewhere else, stored as the text that was typed.
 * `src/components/answers/AnswerLink.tsx` shows that text as text, always,
 * and adds a separate Open button beside an address only when
 * `answerLinkTarget` returns somewhere to go. The button names the site it
 * goes to ("Open docs.google.com"), so the reader sees where before pressing.
 *
 * ## One address or several
 *
 * `answerLinks` splits the answer on white space. A run of `,` and `;` at the
 * end of a piece is punctuation between addresses ("https://a.example.org,
 * https://b.example.org"), so it is taken off before the piece is judged and
 * before its button's address and site are worked out; the line still shows
 * the piece exactly as typed. A comma inside an address stays in it. When
 * every piece, so trimmed, is an address written out with its scheme
 * (`http://` or `https://`), and there are at most `MAX_ANSWER_LINKS` of
 * them, each is a line of its own with its own button under the rules below.
 * Anything else (words and addresses mixed, a piece that is only punctuation,
 * or more addresses than that) is the text alone, with no button at all.
 *
 * ## When an address gets a button
 *
 * The button's address is the one the platform's parser wrote out, never the
 * typed text, and it goes only where the text a reviewer reads says it goes:
 *
 *  - the text begins `http://` or `https://`, in any letter case, so nothing
 *    a parser quietly rewrites (`http:example.org`) gets a button;
 *  - it holds no white space, control character, invisible formatting
 *    character or backslash anywhere (a parser drops tabs and line breaks
 *    from the middle of an address, reads a backslash as a slash, and a
 *    direction mark can make an address read backwards);
 *  - THE SITE AS TYPED is plain ASCII letters, digits, hyphens and dots,
 *    straight after the scheme, with at most a port after it, and it is the
 *    site the parser found, letter for letter in lower case. So a character
 *    that only looks like a slash (`docs.google.com\u2215document`, with U+2215)
 *    or like a letter (a Cyrillic `\u0430`) is text alone, and so is anything
 *    before the site (`https://a.example@b.example` goes to `b.example`);
 *  - the site is a name (`example.org`): never a number, never one word,
 *    never an international name in its `xn--` form;
 *  - the site is not one that only answers on the reader's own machine or
 *    network, or that is reserved and answers nowhere: `localhost`, and any
 *    name ending `.localhost`, `.local`, `.internal`, `.lan`, `.home`,
 *    `.home.arpa`, `.test`, `.invalid` or `.example`;
 *  - it is no longer than `MAX_ANSWER_LINK`.
 *
 * WHAT NO CHECK OF THE NAME CAN DO. A public name can be pointed by its owner
 * at any address, a private one included, so a name that passes here may
 * still lead to a machine on the reader's own network. Nothing here can stop
 * that, and nothing here claims to: the button only opens a page in a new
 * tab, with no way back into this one and no address of this page sent with it.
 *
 * Pure, with no import.
 */

/** The longest address that gets an Open button. A longer one is text alone. */
export const MAX_ANSWER_LINK = 2000;

/** The most addresses one answer may hold and still get buttons. */
export const MAX_ANSWER_LINKS = 5;

/** White space, control characters and the formatting characters that take up no room. */
const HIDDEN_OR_SPACE = /[\s\p{Cc}\p{Cf}\p{Z}]/u;

const SCHEME = /^https?:\/\//i;

/** The scheme a reader that asks for `httpsOnly` accepts. */
const SECURE_SCHEME = /^https:\/\//i;

/**
 * Options for a reader that holds a link to more than the shared default.
 * `httpsOnly` is for the per-course applications: an address that does not start `https://` is the text alone,
 * with no button. Left off, every behaviour here is exactly what it was.
 */
export type AnswerLinkOptions = { httpsOnly?: boolean };

/** The site as typed, straight after the scheme, with at most a port, then the path or the end. */
const TYPED_SITE = /^https?:\/\/([A-Za-z0-9.-]+)(?::[0-9]{1,5})?(?=[/?#]|$)/i;

/**
 * A site's name as the parser writes it out: labels of letters, digits and
 * hyphens, at least two of them, the last beginning with a letter. An
 * address written as a number never ends in a label that begins with a letter.
 */
const SITE_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Names that answer only on the reader's own machine or network, or are reserved and answer nowhere. */
export const LOCAL_ENDINGS = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".home.arpa",
  ".test",
  ".invalid",
  ".example",
] as const;

function isLocal(host: string): boolean {
  return host === "localhost" || LOCAL_ENDINGS.some((ending) => host.endsWith(ending));
}

/** Where an Open button goes, and the site it names. */
export type AnswerLinkTarget = { href: string; host: string };

/** Where the Open button beside one address goes, or null when it gets no button. */
export function answerLinkTarget(text: string, options: AnswerLinkOptions = {}): AnswerLinkTarget | null {
  const typed = text.trim();
  if (typed.length === 0 || typed.length > MAX_ANSWER_LINK) return null;
  if (options.httpsOnly === true && !SECURE_SCHEME.test(typed)) return null;
  if (!SCHEME.test(typed) || HIDDEN_OR_SPACE.test(typed) || typed.includes("\\")) return null;
  const site = TYPED_SITE.exec(typed);
  if (!site) return null;
  let url: URL;
  try {
    url = new URL(typed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  const host = url.hostname;
  if (host !== site[1].toLowerCase()) return null;
  if (host.length > 253 || !SITE_NAME.test(host)) return null;
  if (host.split(".").some((label) => label.startsWith("xn--"))) return null;
  if (isLocal(host)) return null;
  return { href: url.href, host };
}

/** One line of a link answer: an address as typed, and where its button goes, if it gets one. */
export type AnswerLinkLine = { text: string; target: AnswerLinkTarget | null };

export type AnswerLinks =
  /** Drawn as the text alone, with no button. */
  | { kind: "text"; text: string }
  /** One line per address, each with its own button or none. */
  | { kind: "links"; lines: AnswerLinkLine[] };

/** A piece with the run of `,` and `;` at its end taken off. Walked by hand, so a long run costs its length once. */
function withoutTrailingSeparators(piece: string): string {
  let end = piece.length;
  while (end > 0 && (piece[end - 1] === "," || piece[end - 1] === ";")) end -= 1;
  return piece.slice(0, end);
}

/** An answer to a question that asks for a link, as it is drawn. */
export function answerLinks(text: string, options: AnswerLinkOptions = {}): AnswerLinks {
  const scheme = options.httpsOnly === true ? SECURE_SCHEME : SCHEME;
  const pieces = text
    .split(/\s+/)
    .filter((piece) => piece !== "")
    .map((piece) => ({ typed: piece, address: withoutTrailingSeparators(piece) }));
  if (
    pieces.length === 0 ||
    pieces.length > MAX_ANSWER_LINKS ||
    !pieces.every(({ address }) => address !== "" && scheme.test(address))
  ) {
    return { kind: "text", text };
  }
  return {
    kind: "links",
    lines: pieces.map(({ typed, address }) => ({ text: typed, target: answerLinkTarget(address, options) })),
  };
}
