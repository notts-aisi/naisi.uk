/**
 * THE KIT'S CARDS: A LINE UNDER A CARD, AND A CARD THAT CANNOT BE CHOSEN
 * (run via `npm test`).
 *
 * `ChoiceCards` (one of a few) and `TickCards` (any of a few) in
 * `src/components/ui/ChoiceCards.tsx` share one card shape. Two things a card
 * may carry, each optional:
 *
 *  - `note`: a muted second line under the card's words, drawn as the kit's
 *    `OptionRow` description, inside the card's own label, so it is part of
 *    what the card says to a screen reader; or several paragraphs, each on a
 *    line of its own there;
 *  - `disabled`: this card alone cannot be chosen, drawn shut beside the
 *    others (the set says why, in its own note).
 *
 * A card with neither is drawn exactly as before, so no existing caller
 * changes. Drawn here without a browser.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { loadTs } = createLoader({
  stubs: new Map([
    ["./ChoiceCards.module.css", STYLES],
    ["./OptionRow.module.css", STYLES],
  ]),
});
const { default: ChoiceCards, TickCards } = await loadTs("components/ui/ChoiceCards.tsx");

const draw = (type, props) => renderToStaticMarkup(createElement(type, { name: "c", legend: "Which?", onChange() {}, ...props }));

/** Each card's <label>, its input's attributes, and the words inside it. */
function cards(html) {
  return [...html.matchAll(/<label class="row boxed">(<input[^>]*>)[\s\S]*?<span class="text">([\s\S]*?)<\/span><\/label>/g)].map(([, input, text]) => ({
    value: /value="([^"]*)"/.exec(input)[1],
    disabled: /\sdisabled=""/.test(input),
    words: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    note: /<span class="description">([^<]*)<\/span>/.exec(text)?.[1] ?? null,
  }));
}

const PLAIN = [
  { value: "a", label: "Send it" },
  { value: "b", label: "Don’t send it" },
];

describe("a card's own line, and a card that cannot be chosen", () => {
  for (const [name, Cards, value] of [
    ["ChoiceCards", ChoiceCards, "a"],
    ["TickCards", TickCards, ["a"]],
  ]) {
    test(`${name}: cards with neither are drawn as before: no second line, nothing shut`, () => {
      const drawn = cards(draw(Cards, { options: PLAIN, value }));
      assert.deepEqual(drawn, [
        { value: "a", disabled: false, words: "Send it", note: null },
        { value: "b", disabled: false, words: "Don’t send it", note: null },
      ]);
      assert.doesNotMatch(draw(Cards, { options: PLAIN, value }), /description/);
    });

    test(`${name}: a card's note is its second line, inside its own label`, () => {
      const drawn = cards(draw(Cards, { options: [{ ...PLAIN[0], note: "Three questions, about a minute." }, PLAIN[1]], value }));
      assert.deepEqual(drawn[0], { value: "a", disabled: false, words: "Send it Three questions, about a minute.", note: "Three questions, about a minute." });
      assert.equal(drawn[1].note, null);
      // A note of nothing draws no line.
      assert.equal(cards(draw(Cards, { options: [{ ...PLAIN[0], note: null }, { ...PLAIN[1], note: "" }], value }))[1].note, null);
    });

    test(`${name}: a card's note of several paragraphs draws each on a line of its own, in order, inside its own label`, () => {
      const html = draw(Cards, { options: [{ ...PLAIN[0], note: ["First part.", "Second part.", "Third part."] }, { ...PLAIN[1], note: [] }], value });
      const [first, second] = cards(html);
      assert.equal(first.words, "Send it First part. Second part. Third part.");
      assert.match(html, /<span class="description"><span class="notePart">First part\.<\/span><span class="notePart">Second part\.<\/span><span class="notePart">Third part\.<\/span><\/span>/);
      assert.equal(second.words, "Don’t send it", "no paragraphs draw no line");
    });

    test(`${name}: a card that cannot be chosen is shut, and the others are not; the whole set still shuts as before`, () => {
      const drawn = cards(draw(Cards, { options: [{ ...PLAIN[0], disabled: true }, PLAIN[1]], value }));
      assert.deepEqual(
        drawn.map((card) => [card.value, card.disabled]),
        [
          ["a", true],
          ["b", false],
        ],
      );
      assert.deepEqual(
        cards(draw(Cards, { options: PLAIN, value, disabled: true })).map((card) => card.disabled),
        [true, true],
      );
    });
  }

  test("ChoiceCards: the set's own note still describes the set, beside a card's own line", () => {
    const html = draw(ChoiceCards, { options: [{ ...PLAIN[0], note: "One line.", disabled: true }, PLAIN[1]], value: "b", note: "None can be sent." });
    assert.match(html, /<fieldset class="set" aria-describedby="c-note">/);
    assert.match(html, /<p id="c-note" class="note">None can be sent\.<\/p>/);
    assert.match(html, /<input type="radio" class="input" name="c" checked="" value="b"\/>/);
  });
});
