/**
 * ONE FLAT STRING HOLDING THE SAME TEXT.
 *
 * ## The failure this exists for
 *
 * The readers the guards read source through build their result a character
 * at a time (`out += c`). V8 does not copy on each append: it keeps a tree of
 * joins, one node a character, and flattens it only when something reads the
 * text. A node costs about thirty bytes, so a file's text came back holding
 * about thirty times its own size until it was first searched, and a guard
 * that keeps every file of the tree to search some of them later held all of
 * it. In December 2026 one guard that keeps the tree three times over reached
 * the two gigabytes a CI runner gives a Node process and was killed, on a
 * change that touched nothing it reads.
 *
 * ## What it does
 *
 * Splitting flattens the text and joining writes one sequential string, so
 * what comes back is the same characters in the same order at about a byte a
 * character. It goes through no encoding, so every UTF-16 unit survives as it
 * was, a lone surrogate included.
 *
 * `tests/strip-source.test.mjs` holds the readers to it by measuring, and
 * walks `tests` and `scripts` for a function that returns text it appended to
 * without passing it through here.
 */
export function flatText(text) {
  return text.split("\n").join("\n");
}
