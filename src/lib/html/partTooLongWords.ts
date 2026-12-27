/**
 * What staff are shown where a stored rich text part too long to draw would
 * have been: on a page (`PartTooLongNote`) and in an email preview
 * (`BlockRenderer`'s `staffPreview`). Never in a real send, never to anybody
 * else.
 *
 * Words only, importing nothing: the note is a client component that every
 * page drawing `BlockView` sends to the browser, so it takes its sentence from
 * here and the browser receives the sentence and none of the rich text
 * cleaner. `tests/rich-text-cleaner-in-browser.test.mjs` holds that.
 */
export const PART_TOO_LONG_TO_SHOW = "This part is too long to show. Edit it to split it up.";
