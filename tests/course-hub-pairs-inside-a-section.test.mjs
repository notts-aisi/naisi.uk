/**
 * A PERSON'S OWN PAIR UNDER AN IN THE SESSION INSIDE A SECTION: the week page
 * draws it there exactly as it draws it under In the session at the top of a
 * week, for the person it is and nobody else, driven through the real week
 * page of the pairs world (`tests/lib/pairsWorld.mjs`: Group B with Chloe,
 * Farah and Kofi, Rahul and Sofia facilitating; Amara in Group A; Zach an
 * admin), with week 3's In the session moved into its last section.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Every word in the weeks is made up.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { blockWeekDoc } from "./lib/packsAndCasesWorld.mjs";
import { NOW, PAIRS_WITH_LAPTOPS, RUN, W3_SESSION, makePairsWorld, pairsSeed, textOf, withBeforeYouCome } from "./lib/pairsWorld.mjs";
import { weekBlocksFor } from "./lib/packsAndCasesWorld.mjs";

const w = await makePairsWorld("__pairsInsideASection");

/** Week 3 with its In the session (the one asking for pairs with laptops) moved from the top into its last section. */
function weekThreeInASection() {
  const blocks = withBeforeYouCome(weekBlocksFor("w3"), PAIRS_WITH_LAPTOPS);
  const session = blocks.find((block) => block.type === "inTheSession");
  const rest = blocks.filter((block) => block !== session);
  const last = rest.filter((block) => block.type === "part").at(-1);
  last.blocks.push(session);
  return { blocks: rest, sectionTitle: last.title };
}

const moved = weekThreeInASection();

before(() => mock.timers.enable({ apis: ["Date"], now: NOW }));
after(() => mock.timers.reset());
beforeEach(() => w.reset(pairsSeed({ [`courseRuns/${RUN.agi}/weeks/w03`]: blockWeekDoc(3, "How sure are you, again?", moved.blocks) })));

/** The pair box's words, or "" when the page draws none. */
function pairBoxOf(html) {
  const at = html.indexOf('class="yourPair"');
  if (at === -1) return "";
  return textOf(html.slice(html.lastIndexOf("<", at), html.indexOf("</section>", at)));
}

/** Each phrase, in this order, somewhere in `text`. */
function inOrder(text, phrases) {
  let from = 0;
  for (const phrase of phrases) {
    const at = text.indexOf(phrase, from);
    assert.ok(at >= 0, `missing, or out of order: "${phrase}"`);
    from = at + phrase.length;
  }
}

describe("a person's own pair, under an In the session inside a section", () => {
  test("the week asks for pairs from the In the session inside its section", () => {
    assert.ok(!moved.blocks.some((block) => block.type === "inTheSession"), "nothing at the top");
    assert.deepEqual(w.lib.pairsModel.pairsAskOf(moved.blocks), { blockId: W3_SESSION, laptops: true });
  });

  test("somebody taking part with a pair reads it inside the section, under the guide's words", async () => {
    w.seedGroupB();
    const page = await w.weekPage("chloe", 3);
    inOrder(page.text, [moved.sectionTitle, "In the session", "Before you come (about 5 minutes).", "Your pair", "You’re paired with Kofi.", "Kofi is bringing a laptop."]);
    assert.equal(pairBoxOf(page.html), "Your pair You’re paired with Kofi. Kofi is bringing a laptop.");
  });

  test("somebody taking part with no pair yet reads no pair, and nothing of anybody else's", async () => {
    w.seedPair("chloe", 1, false);
    w.seedPair("kofi", 1, true);
    const page = await w.weekPage("farah", 3);
    assert.equal(pairBoxOf(page.html), "");
    assert.doesNotMatch(page.text, /paired with|is bringing a laptop/);
  });

  test("a facilitator in a pair reads their own", async () => {
    w.seedGroupB();
    assert.equal(pairBoxOf((await w.weekPage("rahul", 3)).html), "Your pair You’re paired with Farah and Sofia. You’re bringing a laptop.");
  });

  test("staff and somebody of another group read no pair at all", async () => {
    w.seedGroupB();
    for (const who of ["zach", "amara"]) {
      const page = await w.weekPage(who, 3);
      assert.ok(page.shell.props, who);
      assert.equal(pairBoxOf(page.html), "", who);
      assert.doesNotMatch(page.text, /paired with|is bringing a laptop/, who);
    }
  });
});
