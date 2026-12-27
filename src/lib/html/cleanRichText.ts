import sanitizeHtml from "sanitize-html";

/**
 * The one place a rich text block's HTML is cleaned before anything draws it.
 *
 * Every page and every email that draws a `richText` block passes its HTML
 * through `cleanRichText` first: `BlockView` for pages, `BlockRenderer` for
 * email, and `neuterRichTextHtml` for a course page's pitch. The work is done
 * by `sanitize-html`, which reads the HTML with `htmlparser2` and writes a
 * new document from the tags and attributes listed below, so it runs the same
 * way in a server component, in a route, in an email render and in the
 * browser, with no DOM. This file is the only one that imports the library,
 * so changing library is a change to this file alone.
 *
 * ## The two lists
 *
 * WEB is what the site's rich text editor writes (`RichTextEditor`: TipTap's
 * StarterKit without headings or code blocks, with Underline and Link):
 * paragraphs, bold, italic, underline, strike, inline code, quotes, lists,
 * line breaks, rules and links. Nothing else is drawn: an element that is not
 * listed is taken away and its text kept, and the elements whose content is
 * not text (`NOT_TEXT`) are taken away with their content.
 *
 * EMAIL is WEB, plus what the server writes into an email's blocks (a
 * button is a link with an inline style, a sign-off a span with a colour, a
 * paragraph may carry its own margin, size and colour) and what an older
 * newsletter written in Markdown becomes (headings, preformatted text,
 * deletions, images). A `style` attribute is kept only on those three tags,
 * only up to `MOST_STYLE_CHARACTERS` long, and only the properties and values
 * in `EMAIL_STYLES`.
 *
 * ## Addresses
 *
 * A link keeps its address when it is `http:`, `https:` or `mailto:`, or a
 * phone number after `tel:` or `sms:` (`PHONE_ADDRESS`), and on a page also
 * when it is a path on this site (`/…`, never `//…`) or a fragment (`#…`).
 * Every other link keeps its text and loses its address. The address must be
 * on the list as written and as a browser reads it, and is written back with
 * nothing at either end but the address. A link that opens a new tab always
 * carries `rel="noopener noreferrer"`.
 *
 * ## How much a block may hold
 *
 * A block is read only when it is at most `MOST_CHARACTERS` long, holds at
 * most `MOST_OPEN` elements open at once and at most `MOST_IMAGES` images
 * (one pass over its characters counts both, see `countBlock`), and what it
 * is written back as must be at most `MOST_CHARACTERS` long too. A block over
 * any bound is not drawn at all: it is never handed to the library, cut short
 * or drawn as text, so cleaning it again is still the same as cleaning it
 * once. What the editor writes is far inside all of them. In an email, a
 * `style` attribute longer than `MOST_STYLE_CHARACTERS` is taken off its
 * element before the library reads it, and the element is drawn without it.
 * `richTextProblem` asks the same reading which bound a block is over, so a
 * save can be refused with a reason before the draw would leave it out.
 *
 * ## What holds for every input
 *
 *  - Only the listed tags and attributes reach the output, every value
 *    escaped and quoted, every stretch of text escaped.
 *  - Every element the output opens, it closes: an unclosed tag ends where
 *    its block ends.
 *  - Cleaning what was cleaned changes nothing (see `cleanRichText`).
 *  - The work stays in proportion to the block's length, and a block over
 *    the bounds costs one look at its length or one pass over its characters.
 *  - It is pure and synchronous.
 */

export type RichTextRules = "web" | "email";

/**
 * The longest block, in characters, the cleaner reads, and the longest it
 * writes back: over ten thousand words of the editor's prose with its links,
 * and about four times the longest older newsletter written in Markdown,
 * which is drawn as one block. The longest block in any seeded email is under
 * a thousand.
 */
const MOST_CHARACTERS = 100_000;

/**
 * The most elements a block may hold open at once. The library writes
 * nothing deeper either (`nestingLimit`). A list the editor nests ten deep,
 * with its paragraph and every mark on its words, holds under thirty.
 */
const MOST_OPEN = 100;

/**
 * The most images a block may hold, on either list. An email draws an image
 * with an address it keeps and leaves out the rest; a page draws none. The
 * editor writes no images, and no seeded email holds more than one.
 */
const MOST_IMAGES = 50;

/**
 * The longest `style` attribute, in characters, an email's paragraph, span or
 * link keeps. The longest the server writes, a button's, is under two
 * hundred; the editor writes none.
 */
const MOST_STYLE_CHARACTERS = 1_000;

/** The bounds, for the tests and for anybody reading what a block may hold. */
export const RICH_TEXT_BOUNDS = {
  characters: MOST_CHARACTERS,
  open: MOST_OPEN,
  images: MOST_IMAGES,
  styleCharacters: MOST_STYLE_CHARACTERS,
} as const;

/** The tags the site's rich text editor writes. */
const EDITOR_TAGS = [
  "p",
  "br",
  "hr",
  "strong",
  "em",
  "u",
  "s",
  "code",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
] as const;

/** What an email's blocks may hold beyond the editor's own tags. */
const EMAIL_EXTRA_TAGS = [
  "span",
  "del",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "img",
] as const;

/**
 * Elements whose content is not text a reader should see: taken away whole,
 * content and all, rather than unwrapped.
 */
const NOT_TEXT = [
  "script",
  "style",
  "textarea",
  "option",
  "select",
  "xmp",
  "noscript",
  "noembed",
  "noframes",
  "plaintext",
  "iframe",
  "object",
  "embed",
  "template",
  "svg",
  "math",
  "title",
];

/** The only `target` a link keeps. */
const NEW_TAB = "_blank";

/** The `rel` words a link keeps. A new tab always gets the first two. */
const LINK_REL_WORDS = ["noopener", "noreferrer", "nofollow"];
const NEW_TAB_REL_WORDS = ["noopener", "noreferrer"];

/** The list styles an ordered list may name. */
const LIST_TYPES = ["1", "a", "A", "i", "I"];

/**
 * What a browser takes out of an address before it reads it: C0 control
 * characters and spaces at either end, and tabs and line breaks anywhere.
 */
const ADDRESS_BREAKS = /[\t\n\r]/g;

/** The address without C0 controls or spaces at either end, read once. */
function trimAddress(address: string): string {
  let start = 0;
  let end = address.length;
  while (start < end && address.charCodeAt(start) <= 0x20) start += 1;
  while (end > start && address.charCodeAt(end - 1) <= 0x20) end -= 1;
  return address.slice(start, end);
}

/**
 * A phone number to call or text: `tel:` or `sms:`, then a number of digits
 * with a `+` in front if it has one and the spaces, dashes, dots and brackets
 * a number is written with. Nothing else may follow the scheme.
 */
const PHONE_ADDRESS = String.raw`(?:tel|sms):\+?[ ().-]*[0-9][0-9 ().-]*$`;

const EMAIL_ADDRESS = new RegExp(String.raw`^(?:(?:https?|mailto):|${PHONE_ADDRESS})`, "i");
const WEB_ADDRESS = new RegExp(String.raw`^(?:(?:https?|mailto):|${PHONE_ADDRESS}|\/(?![/\\])|#)`, "i");
const IMAGE_ADDRESS = /^https?:/i;

/**
 * An address as it is written back, or null when it is not kept: it must be
 * on the list both as written (ends trimmed) and as a browser reads it (tabs
 * and line breaks taken out too), so a character inside a scheme or between
 * the slashes of a path cannot make it read as something else.
 */
function keptAddress(address: string, list: RegExp): string | null {
  const written = trimAddress(address);
  return list.test(written) && list.test(written.replace(ADDRESS_BREAKS, "")) ? written : null;
}

/** Does a link keep this address under these rules? */
export function linkAddressAllowed(address: string, rules: RichTextRules): boolean {
  return keptAddress(address, rules === "web" ? WEB_ADDRESS : EMAIL_ADDRESS) !== null;
}

const PX = "(?:0|[1-9][0-9]{0,2}px)";
const COLOUR = "#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?";
const exactly = (source: string) => new RegExp(`^(?:${source})$`);

/**
 * The inline styles an email's blocks may keep: the properties the server's
 * own buttons, sign-offs and paragraphs use, each with the shape of value they
 * use. Any other property, or any other value, is taken out.
 */
const EMAIL_STYLES: Record<string, Record<string, RegExp[]>> = {
  a: {
    display: [exactly("inline-block")],
    padding: [exactly(`${PX}(?: ${PX}){0,3}`)],
    margin: [exactly(`${PX}(?: ${PX}){0,3}`)],
    "border-radius": [exactly(PX)],
    background: [exactly(`${COLOUR}|transparent`)],
    color: [exactly(COLOUR)],
    "font-weight": [exactly("[1-9]00|bold|normal")],
    "text-decoration": [exactly("none|underline")],
    border: [exactly(`[1-9]px solid ${COLOUR}`)],
  },
  p: {
    margin: [exactly(`${PX}(?: ${PX}){0,3}`)],
    "font-size": [exactly("[1-9][0-9]?px")],
    color: [exactly(COLOUR)],
  },
  span: {
    color: [exactly(COLOUR)],
  },
};

type Attributes = Record<string, string>;

/** A link, rebuilt: an allowed address, a title, a new tab with its `rel`. */
function cleanLink(rules: RichTextRules) {
  return (tagName: string, attribs: Attributes) => {
    const kept: Attributes = {};
    for (const [name, value] of Object.entries(attribs)) {
      if (name === "href") {
        const address = keptAddress(value, rules === "web" ? WEB_ADDRESS : EMAIL_ADDRESS);
        if (address !== null) kept.href = address;
      } else if (name === "title") {
        kept.title = value;
      } else if (name === "target") {
        if (value.trim().toLowerCase() === NEW_TAB) kept.target = NEW_TAB;
      } else if (name === "rel") {
        kept.rel = value;
      } else if (name === "style" && rules === "email" && value.length <= MOST_STYLE_CHARACTERS) {
        kept.style = value;
      }
    }
    const rel: string[] = [];
    for (const word of (kept.rel ?? "").toLowerCase().split(/\s+/)) {
      if (LINK_REL_WORDS.includes(word) && !rel.includes(word)) rel.push(word);
    }
    if (kept.target === NEW_TAB) {
      for (const word of NEW_TAB_REL_WORDS) if (!rel.includes(word)) rel.push(word);
    }
    if (rel.length > 0) kept.rel = rel.join(" ");
    else delete kept.rel;
    return { tagName, attribs: kept };
  };
}

/**
 * A paragraph or a span in an email, without its `style` when that is longer
 * than an email keeps. Every other attribute is left to the lists below.
 */
function withShortStyle(tagName: string, attribs: Attributes) {
  if (attribs.style === undefined || attribs.style.length <= MOST_STYLE_CHARACTERS) return { tagName, attribs };
  const kept: Attributes = { ...attribs };
  delete kept.style;
  return { tagName, attribs: kept };
}

/** An ordered list keeps a whole-number `start` and a listed `type`. */
function cleanOrderedList(tagName: string, attribs: Attributes) {
  const kept: Attributes = {};
  for (const [name, value] of Object.entries(attribs)) {
    if (name === "start" && /^-?[0-9]{1,9}$/.test(value)) kept.start = value;
    else if (name === "type" && LIST_TYPES.includes(value)) kept.type = value;
  }
  return { tagName, attribs: kept };
}

/** An image in an email keeps an `http:` or `https:` source, its alt text and title. */
function cleanImage(tagName: string, attribs: Attributes) {
  const kept: Attributes = {};
  for (const [name, value] of Object.entries(attribs)) {
    if (name === "src") {
      const address = keptAddress(value, IMAGE_ADDRESS);
      if (address !== null) kept.src = address;
    } else if (name === "alt" || name === "title") {
      kept[name] = value;
    }
  }
  return { tagName, attribs: kept };
}

const LINK_ATTRIBUTES = ["href", "title", "target", "rel"];
const ORDERED_LIST_ATTRIBUTES = ["start", "type"];

/** The settings both lists share. */
const COMMON: sanitizeHtml.IOptions = {
  disallowedTagsMode: "discard",
  nonTextTags: NOT_TEXT,
  allowedSchemes: ["http", "https", "mailto", "tel", "sms"],
  allowedSchemesByTag: {},
  allowedSchemesAppliedToAttributes: ["href", "src", "cite"],
  allowProtocolRelative: false,
  selfClosing: ["br", "hr", "img"],
  enforceHtmlBoundary: false,
  nestingLimit: MOST_OPEN,
  parser: { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
};

const OPTIONS: Record<RichTextRules, sanitizeHtml.IOptions> = {
  web: {
    ...COMMON,
    allowedTags: [...EDITOR_TAGS],
    allowedAttributes: {
      a: LINK_ATTRIBUTES,
      ol: ORDERED_LIST_ATTRIBUTES,
    },
    transformTags: { a: cleanLink("web"), ol: cleanOrderedList },
  },
  email: {
    ...COMMON,
    allowedTags: [...EDITOR_TAGS, ...EMAIL_EXTRA_TAGS],
    allowedAttributes: {
      a: [...LINK_ATTRIBUTES, "style"],
      ol: ORDERED_LIST_ATTRIBUTES,
      p: ["style"],
      span: ["style"],
      img: ["src", "alt", "title"],
    },
    allowedStyles: EMAIL_STYLES,
    transformTags: {
      a: cleanLink("email"),
      ol: cleanOrderedList,
      img: cleanImage,
      p: withShortStyle,
      span: withShortStyle,
    },
    // An image whose source was not kept draws nothing, so it is not written.
    exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
  },
};

/** Text alone: every tag taken away, the text escaped as a pass escapes it. */
const TEXT_ONLY: sanitizeHtml.IOptions = {
  ...COMMON,
  allowedTags: [],
  allowedAttributes: {},
};

// ---------------------------------------------------------------------------
// How many elements a block holds open at once, and how many images it holds
//
// The library's parser keeps the elements it has open in a list. A block is
// read only when that list stays within `MOST_OPEN` and the block opens at
// most `MOST_IMAGES` images, which one pass over the block's characters finds
// out here, before the library sees it. The pass reads tags where the parser
// reads them (`htmlparser2`'s tokenizer, which the functions below follow
// state by state) and it never counts fewer open elements, or fewer images,
// than the parser opens:
//
//  - an element opens wherever the parser opens one, unless it is a line
//    break, a rule or an image, which never hold anything;
//  - an end tag closes the element last opened, and only when it names it;
//    an end tag that names an element further down closes nothing here,
//    although the parser may close more;
//  - every start tag named `img` or `image` counts as an image;
//  - after an `svg` or `math` element, where the parser reads tags in
//    another way, every later tag counts as one more open element, and every
//    later tag named `img` or `image` as one more image.
//
// No regular expression is used, no string is built, and every character is
// looked at a bounded number of times: the pass works on positions and
// character codes alone, so it takes time in proportion to the block.
// ---------------------------------------------------------------------------

const TAB = 9;
const NEW_LINE = 10;
const FORM_FEED = 12;
const CARRIAGE_RETURN = 13;
const SPACE = 32;
const EXCLAMATION_MARK = 33;
const DOUBLE_QUOTE = 34;
const SINGLE_QUOTE = 39;
const DASH = 45;
const SLASH = 47;
const LESS_THAN = 60;
const EQUALS = 61;
const GREATER_THAN = 62;
const QUESTION_MARK = 63;

/** Elements that never hold anything, so are never open. */
const NEVER_OPEN = ["br", "hr", "img"];

/** The names the parser opens an image for. */
const IMAGE_NAMES = ["img", "image"];

/** Elements whose content the parser reads as text up to their own end tag. */
const READ_AS_TEXT = ["iframe", "noembed", "noframes", "script", "style", "title", "textarea", "xmp"];

/** Of those, the ones whose character references are read inside them. */
const READ_AS_TEXT_WITH_REFERENCES = ["title", "textarea"];

/** After this element the rest of the block is text. */
const TEXT_TO_THE_END = "plaintext";

/** After either of these, every later tag counts as one more open element. */
const READ_ANOTHER_WAY = ["svg", "math"];

function isWhitespace(c: number): boolean {
  return c === SPACE || c === NEW_LINE || c === TAB || c === FORM_FEED || c === CARRIAGE_RETURN;
}

/** A character that ends a tag's name. */
function endsName(c: number): boolean {
  return c === SLASH || c === GREATER_THAN || isWhitespace(c);
}

function isAsciiLetter(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

/** The index of the first character at or after `from` that ends a name, or the length. */
function nameEnd(html: string, from: number): number {
  let at = from;
  while (at < html.length && !endsName(html.charCodeAt(at))) at += 1;
  return at;
}

/** Is `html.slice(from, to)` this lower-case name, letter case aside, as the parser compares it? */
function isNamed(html: string, from: number, to: number, name: string): boolean {
  if (to - from !== name.length) return false;
  for (let at = 0; at < name.length; at += 1) {
    if ((html.charCodeAt(from + at) | 0x20) !== name.charCodeAt(at)) return false;
  }
  return true;
}

/** Is `html.slice(from, to)` one of these lower-case names, letter case aside? */
function isOneOf(html: string, from: number, to: number, names: readonly string[]): boolean {
  for (const name of names) if (isNamed(html, from, to, name)) return true;
  return false;
}

/**
 * Do the names `html.slice(from, to)` and `html.slice(otherFrom, otherTo)`
 * name the same element? A letter matches its other case and any other
 * character only itself, so this never calls two names the same when the
 * parser, which compares them in lower case, would not.
 */
function sameName(html: string, from: number, to: number, otherFrom: number, otherTo: number): boolean {
  if (to - from !== otherTo - otherFrom) return false;
  for (let at = 0; at < to - from; at += 1) {
    const c = html.charCodeAt(from + at);
    const d = html.charCodeAt(otherFrom + at);
    if (c !== d && !(isAsciiLetter(c) && (c | 0x20) === (d | 0x20))) return false;
  }
  return true;
}

/** Does the tag name that starts at `from` read `img` or `image`? Looks at six characters at most. */
function namesAnImage(html: string, from: number): boolean {
  for (const name of IMAGE_NAMES) {
    const to = from + name.length;
    if (to <= html.length && isNamed(html, from, to, name) && (to === html.length || endsName(html.charCodeAt(to)))) {
      return true;
    }
  }
  return false;
}

/** The text-only element a start tag's name names, or null. */
function readAsTextName(html: string, from: number, to: number): string | null {
  if (isNamed(html, from, to, TEXT_TO_THE_END)) return TEXT_TO_THE_END;
  for (const name of READ_AS_TEXT) if (isNamed(html, from, to, name)) return name;
  return null;
}

/**
 * The index of the `>` that ends a start tag, reading its attributes from
 * `from` (the character that ended its name) the way the parser reads them,
 * or the length when the block ends first.
 */
function startTagEnd(html: string, from: number): number {
  const BEFORE_NAME = 0;
  const SELF_CLOSING = 1;
  const IN_NAME = 2;
  const AFTER_NAME = 3;
  const BEFORE_VALUE = 4;
  const IN_DOUBLE_QUOTES = 5;
  const IN_SINGLE_QUOTES = 6;
  const UNQUOTED = 7;
  let state = BEFORE_NAME;
  for (let at = from; at < html.length; at += 1) {
    const c = html.charCodeAt(at);
    if (state === BEFORE_NAME) {
      if (c === GREATER_THAN) return at;
      if (c === SLASH) state = SELF_CLOSING;
      else if (!isWhitespace(c)) state = IN_NAME;
    } else if (state === SELF_CLOSING) {
      if (c === GREATER_THAN) return at;
      if (!isWhitespace(c)) {
        state = BEFORE_NAME;
        at -= 1; // read again
      }
    } else if (state === IN_NAME) {
      if (c === EQUALS || endsName(c)) {
        state = AFTER_NAME;
        at -= 1;
      }
    } else if (state === AFTER_NAME) {
      if (c === EQUALS) state = BEFORE_VALUE;
      else if (c === SLASH || c === GREATER_THAN) {
        state = BEFORE_NAME;
        at -= 1;
      } else if (!isWhitespace(c)) state = IN_NAME;
    } else if (state === BEFORE_VALUE) {
      if (c === DOUBLE_QUOTE) state = IN_DOUBLE_QUOTES;
      else if (c === SINGLE_QUOTE) state = IN_SINGLE_QUOTES;
      else if (!isWhitespace(c)) {
        state = UNQUOTED;
        at -= 1;
      }
    } else if (state === IN_DOUBLE_QUOTES) {
      if (c === DOUBLE_QUOTE) state = BEFORE_NAME;
    } else if (state === IN_SINGLE_QUOTES) {
      if (c === SINGLE_QUOTE) state = BEFORE_NAME;
    } else if (c === GREATER_THAN || isWhitespace(c)) {
      state = BEFORE_NAME;
      at -= 1;
    }
  }
  return html.length;
}

/** The character at `index` in the end tag `</name`. */
function endTagCharacter(name: string, index: number): number {
  if (index === 0) return LESS_THAN;
  if (index === 1) return SLASH;
  return name.charCodeAt(index - 2);
}

/**
 * Where the text inside a text-only element ends: the index of the character
 * that ends its end tag's name, or -1 when the block ends first. The parser
 * matches `</name` one character at a time with the case bit set, and away
 * from a partial match it looks only for the next `<`, unless character
 * references are read inside the element.
 */
function textEnd(html: string, from: number, name: string): number {
  const endLength = name.length + 2;
  const everyCharacter = READ_AS_TEXT_WITH_REFERENCES.includes(name);
  let matched = 0;
  for (let at = from; at < html.length; at += 1) {
    const c = html.charCodeAt(at);
    if (matched === endLength) {
      if (endsName(c)) return at;
      matched = 0;
    }
    if ((c | 0x20) === endTagCharacter(name, matched)) {
      matched += 1;
    } else if (matched === 0) {
      if (!everyCharacter) {
        const next = html.indexOf("<", at + 1);
        if (next < 0) return -1;
        at = next;
        matched = 1;
      }
    } else {
      matched = c === LESS_THAN ? 1 : 0;
    }
  }
  return -1;
}

/** The parser's own end of a comment, `--!>`, of which `-->` is accepted too. */
const COMMENT_ENDING = [DASH, DASH, EXCLAMATION_MARK, GREATER_THAN];

/** The index of the `>` that ends a comment whose text starts at `from`, or -1. */
function commentEnd(html: string, from: number): number {
  const ENDING = COMMENT_ENDING;
  let matched = 0;
  for (let at = from; at < html.length; at += 1) {
    const c = html.charCodeAt(at);
    if (matched <= 1 && at === from + matched && c === GREATER_THAN) return at;
    if (matched === 2 && c === GREATER_THAN) return at;
    if (matched === 3 && c !== GREATER_THAN) {
      matched = c === DASH ? 1 : 0;
    } else if (c === ENDING[matched]) {
      matched += 1;
      if (matched === ENDING.length) return at;
    } else if (matched === 0) {
      const dash = html.indexOf("-", at + 1);
      if (dash < 0) return -1;
      at = dash;
      matched = 1;
    } else if (c !== ENDING[matched - 1]) {
      matched = 0;
    }
  }
  return -1;
}

/** What one pass over a block counts. */
interface BlockCounts {
  /** The most elements open at once, never fewer than the parser holds. */
  open: number;
  /** The images, never fewer than the parser opens. */
  images: number;
}

/**
 * The most elements a block holds open at once, and the images it holds,
 * never fewer than the library's parser: see the head of this section.
 * Counting stops as soon as either passes the number given for it.
 */
function countBlock(html: string, openAbove: number, imagesAbove: number): BlockCounts {
  // Each open element is held as where its name starts and ends in the block.
  const nameFrom: number[] = [];
  const nameTo: number[] = [];
  let most = 0;
  let images = 0;
  const deeper = (depth: number): boolean => {
    if (depth > most) most = depth;
    return most > openAbove;
  };
  const oneMoreImage = (): boolean => {
    images += 1;
    return images > imagesAbove;
  };
  const counted = (): BlockCounts => ({ open: most, images });
  let at = 0;
  while (at < html.length) {
    const lessThan = html.indexOf("<", at);
    if (lessThan < 0 || lessThan + 1 >= html.length) break;
    at = lessThan + 1;
    const c = html.charCodeAt(at);

    if (isAsciiLetter(c)) {
      // A start tag. The parser opens its element when its name ends.
      const end = nameEnd(html, at);
      if (end >= html.length) break;
      if (namesAnImage(html, at) && oneMoreImage()) return counted();
      if (!isOneOf(html, at, end, NEVER_OPEN)) {
        nameFrom.push(at);
        nameTo.push(end);
        if (deeper(nameFrom.length)) return counted();
      }
      if (isOneOf(html, at, end, READ_ANOTHER_WAY)) {
        // From here, every tag counts as one more open element.
        let depth = nameFrom.length;
        for (let next = html.indexOf("<", end); next >= 0 && next + 1 < html.length; next = html.indexOf("<", next + 1)) {
          const after = html.charCodeAt(next + 1);
          if (!isAsciiLetter(after) && after !== SLASH) continue;
          if (deeper((depth += 1))) return counted();
          if (namesAnImage(html, next + 1) && oneMoreImage()) return counted();
        }
        return counted();
      }
      const tagEnd = startTagEnd(html, end);
      if (tagEnd >= html.length) break;
      at = tagEnd + 1;
      const textOnly = readAsTextName(html, lessThan + 1, end);
      if (textOnly === TEXT_TO_THE_END) break;
      if (textOnly !== null) {
        const closing = textEnd(html, at, textOnly);
        if (closing < 0) break;
        // The text-only element is the one this start tag opened.
        if (nameFrom[nameFrom.length - 1] === lessThan + 1) {
          nameFrom.pop();
          nameTo.pop();
        }
        const closed = html.charCodeAt(closing) === GREATER_THAN ? closing : html.indexOf(">", closing + 1);
        if (closed < 0) break;
        at = closed + 1;
      }
    } else if (c === SLASH) {
      // An end tag, `</>`, or a comment that ends at the next `>`.
      const first = at + 1;
      if (first >= html.length) break;
      const d = html.charCodeAt(first);
      if (isAsciiLetter(d)) {
        const end = nameEnd(html, first);
        if (end >= html.length) break;
        const top = nameFrom.length - 1;
        if (top >= 0 && sameName(html, nameFrom[top], nameTo[top], first, end)) {
          nameFrom.pop();
          nameTo.pop();
        }
        // With no paragraph open, the parser opens one here and closes it at once.
        else if (isNamed(html, first, end, "p") && deeper(nameFrom.length + 1)) return counted();
        const closed = html.charCodeAt(end) === GREATER_THAN ? end : html.indexOf(">", end + 1);
        if (closed < 0) break;
        at = closed + 1;
      } else if (d === GREATER_THAN) {
        at = first + 1;
      } else {
        const closed = html.indexOf(">", first + 1);
        if (closed < 0) break;
        at = closed + 1;
      }
    } else if (c === EXCLAMATION_MARK) {
      // A comment, which `<!--` starts and anything else after `<!` is read
      // as up to the next `>` (the library spells a CDATA opener so that it
      // is read this way too, as a browser reads it).
      const first = at + 1;
      const closed =
        html.charCodeAt(first) === DASH && html.charCodeAt(first + 1) === DASH
          ? commentEnd(html, first + 2)
          : html.indexOf(">", first);
      if (closed < 0) break;
      at = closed + 1;
    } else if (c === QUESTION_MARK) {
      const closed = html.indexOf(">", at + 1);
      if (closed < 0) break;
      at = closed + 1;
    }
    // Anything else after `<` is text, and is read again from where it is.
  }
  return counted();
}

/**
 * The most elements a block holds open at once, never fewer than the
 * library's parser holds. Counting stops as soon as it passes `stopAbove`.
 */
export function mostOpenAtOnce(html: string, stopAbove: number = Infinity): number {
  return countBlock(html, stopAbove, Infinity).open;
}

/** The images a block holds, never fewer than the library's parser opens. */
export function imagesIn(html: string): number {
  return countBlock(html, Infinity, Infinity).images;
}

/**
 * Why the cleaner will not read a block, or will not draw what it reads:
 * longer than a block may be (as written, or once cleaned), by `over`
 * characters; more elements open at once than a block may hold; or more
 * images than a block may hold.
 */
export type RichTextProblem =
  | { kind: "too-long"; over: number }
  | { kind: "too-deep" }
  | { kind: "too-many-images" };

/** Is a block short and shallow enough, with few enough images, for the cleaner to read? Null when it is. */
function outOfBounds(html: string): RichTextProblem | null {
  if (html.length > MOST_CHARACTERS) return { kind: "too-long", over: html.length - MOST_CHARACTERS };
  const counts = countBlock(html, MOST_OPEN, MOST_IMAGES);
  if (counts.open > MOST_OPEN) return { kind: "too-deep" };
  if (counts.images > MOST_IMAGES) return { kind: "too-many-images" };
  return null;
}

/** A cleaned form longer than a block may be. */
function writtenTooLong(out: string): RichTextProblem {
  return { kind: "too-long", over: out.length - MOST_CHARACTERS };
}

/**
 * How many passes a block may take to come to rest. Everything the editor
 * writes takes one, and anything else seen so far at most two.
 */
const MOST_PASSES = 4;

/**
 * One block read as `cleanRichText` reads it: what it draws, or why it draws
 * nothing because of a bound. The only reading there is: `cleanRichText`
 * returns its `drawn` and `richTextProblem` its `refused`, so the two can
 * never disagree about a block.
 */
function readBlock(html: string, rules: RichTextRules): { drawn: string } | { refused: RichTextProblem } {
  if (typeof html !== "string" || html === "") return { drawn: "" };
  const bound = outOfBounds(html);
  if (bound) return { refused: bound };
  let out = sanitizeHtml(html, OPTIONS[rules]);
  if (out.length > MOST_CHARACTERS) return { refused: writtenTooLong(out) };
  // At rest already: a pass that changed nothing will change nothing again,
  // and text with no tag left in it is written the way a pass writes text.
  if (out === html || !out.includes("<")) return { drawn: out };
  for (let pass = 1; pass < MOST_PASSES; pass += 1) {
    const again = sanitizeHtml(out, OPTIONS[rules]);
    if (again === out) return { drawn: out };
    if (again.length > MOST_CHARACTERS) return { refused: writtenTooLong(again) };
    out = again;
  }
  const text = sanitizeHtml(out, TEXT_ONLY);
  return text.length > MOST_CHARACTERS ? { refused: writtenTooLong(text) } : { drawn: text };
}

/**
 * A rich text block's HTML, cleaned for a page (`"web"`) or an email
 * (`"email"`). See the head of this file for what each keeps.
 *
 * The cleaned HTML is read again until a pass changes nothing. The parser
 * closes an element that the next one implies is closed (a paragraph before a
 * list, a link before another link) only when nothing else stands between
 * them, so an element taken away by one pass can leave two neighbours that
 * the next pass sets side by side. Reading to rest is what makes cleaning
 * twice the same as cleaning once. A block that has not come to rest within
 * `MOST_PASSES` is drawn as its text alone, which is at rest by construction.
 * What the editor writes comes through the first pass unchanged, so it is
 * read once.
 *
 * A block over any of the bounds at the head of this file draws nothing, and
 * so does one whose cleaned form would be longer than the bound: what is
 * drawn is always inside every bound, so cleaning it again reads it and
 * changes nothing. `richTextProblem` says which bound.
 */
export function cleanRichText(html: string, rules: RichTextRules): string {
  const read = readBlock(html, rules);
  return "drawn" in read ? read.drawn : "";
}

/**
 * Would `cleanRichText` refuse this block, and why? Null when it draws it
 * (an empty block, or one that cleans to nothing, is drawn: as nothing).
 *
 * It is asked of the block as the cleaner will meet it, by the cleaner's own
 * reading: the same bounds, the same scan, the same passes. So a block under
 * the length as written but over it once cleaned (an `&` is written back as
 * `&amp;`) is too long, by as many characters as its cleaned form is over,
 * and a save this answers null for is never one the draw then refuses.
 *
 * A block drawn by both a page and an email is asked with both lists, and
 * the answer is the one that is further over: the length of the cleaned form
 * is the only answer that differs between the two lists, because the other
 * bounds are read from the block as written.
 */
export function richTextProblem(html: string, rules: RichTextRules | readonly RichTextRules[]): RichTextProblem | null {
  let worst: RichTextProblem | null = null;
  for (const list of typeof rules === "string" ? [rules] : rules) {
    const read = readBlock(html, list);
    if ("drawn" in read) continue;
    const found = read.refused;
    if (found.kind !== "too-long") return found;
    if (worst === null || (worst.kind === "too-long" && found.over > worst.over)) worst = found;
  }
  return worst;
}

/**
 * The tags and attributes each list keeps, for the tests and for anybody
 * reading what a page or an email can hold. Read-only copies.
 */
export const RICH_TEXT_RULES: Readonly<
  Record<RichTextRules, { tags: readonly string[]; attributes: Readonly<Record<string, readonly string[]>> }>
> = {
  web: {
    tags: [...EDITOR_TAGS],
    attributes: { a: LINK_ATTRIBUTES, ol: ORDERED_LIST_ATTRIBUTES },
  },
  email: {
    tags: [...EDITOR_TAGS, ...EMAIL_EXTRA_TAGS],
    attributes: {
      a: [...LINK_ATTRIBUTES, "style"],
      ol: ORDERED_LIST_ATTRIBUTES,
      p: ["style"],
      span: ["style"],
      img: ["src", "alt", "title"],
    },
  },
};
