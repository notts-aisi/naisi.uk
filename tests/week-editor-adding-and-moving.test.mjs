/**
 * ADDING, MOVING, DUPLICATING AND REMOVING ON THE WEEK EDITOR'S PAGE: the
 * pure moves (`src/lib/courses/weekEditor/moves.ts`), the add menu, and the
 * add line, the block's menu and the rail's foot drawn and pressed.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *  1. THE MOVES, ALONE, over every week fixture in the tree
 *     (`tests/lib/weekBlocksFixture.mjs`, each export read as a week, a
 *     week's Markdown as the Weeks tab's paste reads it):
 *     every block moved to every other section, up and down at every place,
 *     duplicated and taken out. Each move the menu offers gives a week the
 *     model accepts (its checks find nothing, and its reader keeps the week
 *     as it is), and each it does not offer is one the model refuses: both
 *     ways. A move keeps every id; a duplicate shares no id with anything in
 *     the week; taking anything out and putting it back gives the week
 *     exactly as it was, This week's covers and a talk's pack included; the
 *     line saying something was taken out is always at an add line the page
 *     draws. Limits near and at; a written answer people have sent offered
 *     only to a section due the same way.
 *  2. THE ADD MENU: every kind of block is in the menu or named as never
 *     added, once; the menu offers a kind in a place exactly when the model
 *     lets it sit there, its panel has a form (the kinds' own list) and it
 *     has a shape to start from, both ways; a kind given a form with no
 *     shape to start from fails here until one is decided.
 *  3. DRAWN AND PRESSED (React's hooks drawn by hand,
 *     `tests/lib/handRenderer.mjs`): the add line, the block's menu and the
 *     rail's foot each change the week through the store's one way, choose
 *     what they add, and say a limit before it is reached; a removal says
 *     where an answered block stood and puts it back; nothing is offered
 *     while somebody else holds the week.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import * as FIXTURES from "./lib/weekBlocksFixture.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader();
const M = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const moves = await loadTs(join("lib", "courses", "weekEditor", "moves.ts"));
// The one check of a sent answer's due, which the Save asks: the menu's own reading of it is held to it below.
const { dueLockedChanges } = await loadTs(join("lib", "courses", "weekBlocks", "settle.ts"));
const { ADD_GROUPS, KIND_LINES, MOVE_WORDS, NOT_IN_THE_ADD_MENU } = await loadTs(join("lib", "courses", "weekEditor", "words", "moves.ts"));
const { KIND_NAMES } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));

// ---------------------------------------------------------------------------
// The fixtures, and what the model accepts
// ---------------------------------------------------------------------------

/** Every week fixture in the tree: each export of the fixtures' module, read as a week. One it cannot read fails. */
function fixtureWeeks() {
  const out = [];
  for (const [name, make] of Object.entries(FIXTURES)) {
    const made = typeof make === "function" ? make() : make;
    if (Array.isArray(made)) out.push([name, made]);
    else if (made && Array.isArray(made.blocks)) out.push([name, made.blocks]);
    // A week's Markdown, read as the Weeks tab's paste reads it, ids given.
    else if (typeof made === "string") out.push([`${name}, pasted`, readPastedWeek({ markdown: made, weekNumber: 3, stored: null }).blocks]);
    else throw new Error(`${name}: an export of the week fixtures this suite cannot read as a week`);
  }
  return out;
}
const WEEKS = fixtureWeeks();

/** The model accepts a week: its checks find nothing, and its reader keeps it exactly as it is. */
const accepts = (blocks) => M.weekBlocksProblems(blocks).length === 0 && isDeepStrictEqual(M.sanitizeWeekBlocks(blocks), blocks);
const why = (blocks) => JSON.stringify({ problems: M.weekBlocksProblems(blocks), keeps: isDeepStrictEqual(M.sanitizeWeekBlocks(blocks), blocks) });
/** Every id in a week with what it names, sorted. */
const idsOf = (blocks) => M.weekItems(blocks).map((item) => `${item.kind}:${item.id}`).sort();
const NO_SENT = () => 0;

/** The same move done by hand, with no check of its own: the block taken out of its list and put at the end of the section. */
function rawMoveTo(blocks, id, sectionId) {
  const next = structuredClone(blocks);
  let block = null;
  const top = next.findIndex((each) => each.id === id);
  if (top >= 0) block = next.splice(top, 1)[0];
  for (const each of next) {
    if (block || each.type !== "part") continue;
    const at = each.blocks.findIndex((child) => child.id === id);
    if (at >= 0) block = each.blocks.splice(at, 1)[0];
  }
  next.find((each) => each.id === sectionId).blocks.push(block);
  return next;
}

/** The same swap done by hand: with the neighbour in its list, or a section with the neighbouring section. */
function rawSwap(blocks, id, step) {
  const next = structuredClone(blocks);
  const lists = [next, ...next.filter((each) => each.type === "part").map((each) => each.blocks)];
  for (const list of lists) {
    const at = list.findIndex((each) => each.id === id);
    if (at < 0) continue;
    let other = at + step;
    if (list === next && list[at].type === "part") {
      const parts = list.flatMap((each, index) => (each.type === "part" ? [index] : []));
      other = parts[parts.indexOf(at) + step] ?? -1;
    }
    if (other < 0 || other >= list.length) return null;
    [list[at], list[other]] = [list[other], list[at]];
    return next;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. The moves, alone
// ---------------------------------------------------------------------------

describe("1. the moves, alone", () => {
  test("every week fixture in the tree is one the model accepts, and there is more than one", () => {
    assert.ok(WEEKS.length >= 3, WEEKS.map(([name]) => name).join(", "));
    for (const [name, blocks] of WEEKS) assert.ok(accepts(blocks), `${name}: ${why(blocks)}`);
  });

  test("Move to: every block to every other section is offered exactly where the model accepts it, and keeps every id", () => {
    let offered = 0;
    let refused = 0;
    // Each fixture as it is, and with its first section filled to the most a section holds.
    const filler = (n) => ({ id: `lb-fill${n}`, type: "linkBox", label: "A made-up link box", hint: "", driveOnly: false, minutes: null });
    const filled = WEEKS.map(([name, blocks]) => {
      const first = blocks.find((block) => block.type === "part");
      const more = Array.from({ length: L.maxPartBlocks - first.blocks.length }, (_, n) => filler(n));
      return [`${name}, its first section full`, blocks.map((block) => (block === first ? { ...block, blocks: [...block.blocks, ...more] } : block))];
    });
    for (const [name, blocks] of [...WEEKS, ...filled]) {
      assert.ok(accepts(blocks), `${name}: ${why(blocks)}`);
      const sections = blocks.filter((block) => block.type === "part");
      for (const block of M.allBlocks(blocks)) {
        if (block.type === "part") {
          assert.equal(moves.moveTargets(blocks, block.id, NO_SENT), null, `${name}: a section has no Move to`);
          continue;
        }
        const own = moves.findBlock(blocks, block.id).sectionId;
        if (own === null) {
          // A block at the week's top moves only up and down, so no move the menu makes is one way.
          assert.equal(moves.moveTargets(blocks, block.id, NO_SENT), null, `${name}: ${block.id} at the top has no Move to`);
          continue;
        }
        const targets = moves.moveTargets(blocks, block.id, NO_SENT) ?? [];
        for (const section of sections) {
          if (section.id === own) continue;
          const target = targets.find((each) => each.sectionId === section.id);
          const modelSays = accepts(rawMoveTo(blocks, block.id, section.id));
          const on = target !== undefined && target.off === null;
          assert.equal(on, modelSays, `${name}: ${block.id} to ${section.id}: the menu says ${on}, the model ${modelSays}`);
          if (on) {
            const moved = moves.moveToSection(blocks, block.id, section.id);
            assert.ok(accepts(moved), `${name}: ${block.id} to ${section.id}: ${why(moved)}`);
            assert.deepEqual(idsOf(moved), idsOf(blocks), "every id kept");
            assert.equal(moves.findBlock(moved, block.id).sectionId, section.id);
            assert.equal(section.blocks.length, moved.find((each) => each.id === section.id).blocks.length - 1, "at the end of it");
            offered += 1;
          } else {
            assert.equal(target?.off, "full", `${name}: ${block.id} to ${section.id}: off only for a full section, with no sent answers`);
            assert.equal(moves.moveToSection(blocks, block.id, section.id), null);
            refused += 1;
          }
        }
        // Numbered as the page numbers its sections.
        for (const target of targets) assert.equal(target.number, sections.findIndex((each) => each.id === target.sectionId) + 1);
      }
    }
    assert.ok(offered > 20 && refused > 20, `${offered} offered, ${refused} refused: both kinds are exercised`);
  });

  test("Move up and Move down: offered exactly where the model accepts the swap, off at the ends, every id kept", () => {
    let both = 0;
    for (const [name, blocks] of WEEKS) {
      for (const block of M.allBlocks(blocks)) {
        for (const step of [-1, 1]) {
          const moved = moves.moveBy(blocks, block.id, step);
          const raw = rawSwap(blocks, block.id, step);
          const modelSays = raw !== null && accepts(raw);
          assert.equal(moved !== null, modelSays, `${name}: ${block.id} by ${step}`);
          if (moved) {
            assert.ok(isDeepStrictEqual(moved, raw), `${name}: ${block.id} by ${step} is the swap`);
            assert.deepEqual(idsOf(moved), idsOf(blocks));
            both += 1;
          }
        }
      }
      // At the ends, inside a section and among sections: off.
      for (const part of blocks.filter((block) => block.type === "part")) {
        if (part.blocks.length === 0) continue;
        assert.equal(moves.moveBy(blocks, part.blocks[0].id, -1), null, `${name}: ${part.blocks[0].id} is first in its section`);
        assert.equal(moves.moveBy(blocks, part.blocks.at(-1).id, 1), null, `${name}: ${part.blocks.at(-1).id} is last in its section`);
      }
      const parts = blocks.filter((block) => block.type === "part");
      assert.equal(moves.moveBy(blocks, parts[0].id, -1), null, "the first section goes no higher");
      assert.equal(moves.moveBy(blocks, parts.at(-1).id, 1), null, "the last section goes no lower");
    }
    assert.ok(both > 40, `${both}`);
  });

  test("a section moves among sections: it changes places with the next section, the blocks at the top between them staying put", () => {
    const blocks = FIXTURES.syntheticWeekBlocks();
    const order = (list) => list.map((block) => block.id);
    const before = order(blocks);
    const moved = moves.moveBy(blocks, "pt-1", 1);
    const after = order(moved);
    assert.equal(after.indexOf("pt-2"), before.indexOf("pt-1"));
    assert.equal(after.indexOf("pt-1"), before.indexOf("pt-2"));
    for (const id of ["tw-1", "tx-why", "oc-1", "cn-1", "tx-before", "cs-1", "is-1"]) assert.equal(after.indexOf(id), before.indexOf(id), id);
  });

  test("Duplicate: a copy straight after the block, sharing no id with anything in the week, for every block of every fixture", () => {
    let copies = 0;
    for (const [name, blocks] of WEEKS) {
      const before = new Set(M.weekItems(blocks).map((item) => item.id));
      for (const block of M.allBlocks(blocks)) {
        const off = moves.duplicateOff(blocks, block.id);
        const made = moves.duplicate(blocks, block.id);
        if (block.type === "part") {
          assert.equal(off, "section", "a section's menu has no Duplicate");
          continue;
        }
        const once = block.type === "thisWeek" || block.type === "outcomes" || (block.type === "text" && ["why", "before"].includes(block.role));
        if (once) {
          assert.equal(off, "heldOnce", `${name}: ${block.id}`);
          assert.equal(made, null);
          continue;
        }
        assert.equal(off, null, `${name}: ${block.id}`);
        assert.ok(accepts(made.blocks), `${name}: ${block.id}: ${why(made.blocks)}`);
        const found = moves.findBlock(made.blocks, made.id);
        const original = moves.findBlock(blocks, block.id);
        assert.equal(found.sectionId, original.sectionId);
        assert.equal(found.index, original.index + 1, "straight after it");
        const copied = M.weekItems([found.block]).map((item) => item.id);
        assert.equal(copied.length, M.weekItems([block]).length, "everything inside it is copied");
        for (const id of copied) assert.ok(!before.has(id), `${name}: ${block.id}'s copy reuses ${id}`);
        const all = M.weekItems(made.blocks).map((item) => item.id);
        assert.equal(new Set(all).size, all.length, "no id twice");
        // Nothing else changed, the original included.
        assert.deepEqual(moves.remove(made.blocks, made.id), blocks);
        // The copy says what the block says.
        const strip = (value) => JSON.stringify(value, (key, each) => (key === "id" ? undefined : each));
        assert.equal(strip(found.block), strip(block));
        copies += 1;
      }
    }
    assert.ok(copies > 30, `${copies}`);
  });

  test("Remove, then Put it back: the week the model accepts, then exactly the week as it was, for everything in every fixture", () => {
    let count = 0;
    for (const [name, blocks] of WEEKS) {
      for (const block of M.allBlocks(blocks)) {
        const removed = moves.remove(blocks, block.id);
        assert.ok(accepts(removed), `${name}: without ${block.id}: ${why(removed)}`);
        const gone = new Set(M.weekItems([block]).map((item) => item.id));
        assert.ok(M.weekItems(removed).every((item) => !gone.has(item.id)), `${name}: ${block.id} and everything in it taken out`);
        const out = moves.takenOut(removed, blocks);
        assert.deepEqual(out.map((each) => each.id), [block.id], `${name}: ${block.id} is what was taken out`);
        // The line saying so is at an add line the page draws.
        const places = moves.addLinePlaces(removed);
        assert.ok(places.some((place) => place.sectionId === out[0].line.sectionId && place.index === out[0].line.index), `${name}: ${block.id}'s line at ${JSON.stringify(out[0].line)}`);
        const back = moves.putBack(removed, blocks, block.id);
        assert.deepEqual(back, blocks, `${name}: ${block.id} put back exactly`);
        assert.deepEqual(moves.takenOut(back, blocks), []);
        count += 1;
      }
    }
    assert.ok(count > 40, `${count}`);
  });

  test("two taken out of one section, put back in either order: the section exactly as it was", () => {
    for (const [name, blocks] of WEEKS) {
      for (const part of blocks.filter((block) => block.type === "part" && block.blocks.length >= 2)) {
        const [a, b] = part.blocks.slice(0, 2).map((block) => block.id);
        const without = moves.remove(moves.remove(blocks, a), b);
        assert.deepEqual(moves.takenOut(without, blocks).map((each) => each.id), [a, b], "in the stored week's order");
        assert.deepEqual(moves.putBack(moves.putBack(without, blocks, a), blocks, b), blocks, `${name}: ${part.id}, a then b`);
        assert.deepEqual(moves.putBack(moves.putBack(without, blocks, b), blocks, a), blocks, `${name}: ${part.id}, b then a`);
      }
    }
  });

  test("a pointer at what is taken out goes with it and comes back with it: This week's covers and a talk's pack", () => {
    const blocks = FIXTURES.syntheticWeekBlocks();
    const covers = (list) => list.find((block) => block.type === "thisWeek").rows.map((row) => row.covers ?? null);
    const without = moves.remove(blocks, "pt-2");
    assert.ok(!covers(without).flat().includes("pt-2"));
    assert.deepEqual(covers(moves.putBack(without, blocks, "pt-2")), covers(blocks));
    const packs = (list) => list.find((block) => block.id === "cs-1").groups.map((group) => group.packId);
    const noPacks = moves.remove(blocks, "pt-3");
    assert.deepEqual(packs(noPacks), [null, null], "a talk names no pack the week no longer has");
    assert.deepEqual(packs(moves.putBack(noPacks, blocks, "pt-3")), packs(blocks));
    // A block moved out of a section before the section is taken out stays where it was moved; the section comes back without it.
    const moved = moves.moveToSection(blocks, "src-2", "pt-1");
    const sectionGone = moves.remove(moved, "pt-2");
    const back = moves.putBack(sectionGone, blocks, "pt-2");
    assert.equal(moves.findBlock(back, "src-2").sectionId, "pt-1");
    assert.deepEqual(
      back.find((block) => block.id === "pt-2").blocks.map((block) => block.id),
      blocks.find((block) => block.id === "pt-2").blocks.map((block) => block.id).filter((id) => id !== "src-2"),
    );
    assert.ok(accepts(back), why(back));
  });

  test("what cannot be put back is not: nothing of that id taken out, or its place full", () => {
    const blocks = FIXTURES.sectionedWeekBlocks();
    assert.equal(moves.putBack(blocks, blocks, "src-s1"), null, "nothing taken out");
    const without = moves.remove(blocks, "src-s1");
    let full = without;
    for (let n = full.find((block) => block.id === "pt-s1").blocks.length; n < L.maxPartBlocks; n += 1) full = moves.addBlock(full, { sectionId: "pt-s1", index: n }, "source").blocks;
    assert.equal(moves.putBack(full, blocks, "src-s1"), null, "its section is full");
  });

  test("the line where something was taken out: a block only when people did something with it, in the words its kind counts in; a section always", () => {
    const blocks = FIXTURES.sectionedWeekBlocks();
    const counts = { "src-s1": { ticks: 3, answers: 0, sent: 0 }, "rs-s1": { ticks: 0, answers: 1, sent: 0 }, "tk-s1": { ticks: 0, answers: 2, sent: 2 } };
    const countsOf = (id) => counts[id] ?? { ticks: 0, answers: 0, sent: 0 };
    const lineOf = (id) => {
      const without = moves.remove(blocks, id);
      return moves.takenOutLine(moves.takenOut(without, blocks)[0], without, countsOf);
    };
    const LAST = " What you typed into it since you last saved isn’t kept.";
    assert.equal(lineOf("src-s1"), `“A first made-up piece” comes out when you save. 3 people have ticked it; the Save will ask first.${LAST}`);
    assert.equal(lineOf("rs-s1"), `“What would change your mind?” comes out when you save. 1 answer is written in it; the Save will ask first.${LAST}`);
    assert.equal(lineOf("tk-s1"), `“Name a pattern” comes out when you save. 2 people have started or finished it; the Save will ask first.${LAST}`, "a task is finished by a press");
    assert.equal(lineOf("lb-s1"), null, "nobody did anything with it: no line");
    assert.equal(lineOf("pt-s3"), `“Try the tool” and its 4 blocks come out when you save. Somebody has ticked or answered some of them, so the Save will ask first.${LAST}`);
    assert.equal(lineOf("pt-s4"), `“Your written answer” and its 1 block come out when you save.${LAST}`);
    assert.equal(MOVE_WORDS.putBack, "Put it back as last saved");
    for (const [name, value] of Object.entries(MOVE_WORDS)) {
      const words = typeof value === "function" ? value("x", 2) : value;
      assert.ok(!/[–—]/.test(words), `${name}: no dashes`);
    }
  });

  test("a limit that is near is said a few blocks before it, and at the limit adding there is off", () => {
    let blocks = [{ id: "pt-near", type: "part", title: "Near the limit", time: "", framing: [], blocks: [] }];
    const room = () => moves.roomIn(blocks, "pt-near");
    while (room().count < L.maxPartBlocks - 4) blocks = moves.addBlock(blocks, { sectionId: "pt-near", index: 0 }, "linkBox").blocks;
    assert.equal(room().near, false);
    blocks = moves.addBlock(blocks, { sectionId: "pt-near", index: 0 }, "linkBox").blocks;
    assert.deepEqual(room(), { count: L.maxPartBlocks - 3, max: L.maxPartBlocks, near: true, full: false });
    while (room().count < L.maxPartBlocks) blocks = moves.addBlock(blocks, { sectionId: "pt-near", index: 0 }, "linkBox").blocks;
    assert.equal(room().full, true);
    assert.equal(moves.addBlock(blocks, { sectionId: "pt-near", index: 0 }, "linkBox"), null, "a full section takes nothing more");
    const someId = blocks[0].blocks[0].id;
    assert.equal(moves.duplicateOff(blocks, someId), "full");
    // A block in another section offered this one off, as full.
    blocks = [...blocks, { id: "pt-other", type: "part", title: "Another", time: "", framing: [], blocks: [] }];
    blocks = moves.addBlock(blocks, { sectionId: "pt-other", index: 0 }, "linkBox").blocks;
    const other = blocks[1].blocks[0].id;
    assert.deepEqual(moves.moveTargets(blocks, other, NO_SENT), [{ sectionId: "pt-near", number: 1, off: "full" }]);
    assert.equal(moves.moveToSection(blocks, other, "pt-near"), null);
    // The top of the week.
    let top = [];
    while (moves.roomIn(top, null).count < L.maxWeekBlocks) top = moves.addSection(top).blocks;
    assert.equal(moves.roomIn(top, null).full, true);
    assert.equal(moves.addSection(top), null);
    assert.equal(MOVE_WORDS.nearSection(L.maxPartBlocks - 2, L.maxPartBlocks), `${L.maxPartBlocks - 2} of ${L.maxPartBlocks} blocks in this section`);
  });

  test("a written answer people have sent is offered only to a section due the same way, said why; with nobody sent, anywhere", () => {
    const blocks = structuredClone(FIXTURES.sectionedWeekBlocks());
    blocks.find((block) => block.id === "pt-s1").due = "before";
    blocks.find((block) => block.id === "pt-s2").due = "atSession";
    assert.ok(accepts(blocks), why(blocks));
    const sent = (id) => (id === "wa-s1" ? 4 : 0);
    const targets = moves.moveTargets(blocks, "wa-s1", sent);
    assert.deepEqual(
      targets.map((target) => [target.number, target.off]),
      [
        [1, null],
        [2, "due"],
        [3, null],
      ],
      "due before the session as sent; section 2 is due at the session",
    );
    assert.ok(moves.moveTargets(blocks, "wa-s1", NO_SENT).every((target) => target.off === null));
  });

  test("a sent written answer's Move to agrees with the Save's own check of its due, both ways, over every fixture with every Due on its sections", () => {
    let off = 0;
    let on = 0;
    for (const [name, fixture] of WEEKS) {
      const parts = fixture.filter((block) => block.type === "part");
      // Every section given each Due in turn, and none: the rule an answer moves into changes with each.
      for (const due of [null, "before", "dayBefore", "atSession"]) {
        for (const given of parts) {
          const blocks = fixture.map((block) => (block.id !== given.id ? block : due === null ? { ...block, due: undefined } : { ...block, due }));
          for (const answer of M.allBlocks(blocks).filter((block) => block.type === "writtenAnswer")) {
            if (moves.findBlock(blocks, answer.id).sectionId === null) continue;
            const sent = new Map([[answer.id, 1]]);
            for (const target of moves.moveTargets(blocks, answer.id, (id) => sent.get(id) ?? 0) ?? []) {
              if (target.off === "full") continue;
              const locked = dueLockedChanges(blocks, moves.moveToSection(blocks, answer.id, target.sectionId), sent).length > 0;
              assert.equal(target.off === "due", locked, `${name}: ${answer.id} to ${target.sectionId}, ${given.id} due ${due}`);
              if (locked) off += 1;
              else on += 1;
            }
          }
        }
      }
    }
    assert.ok(off > 5 && on > 5, `${off} off, ${on} on: both are exercised`);
  });

  test("where a block is once it has moved, said for a screen reader", () => {
    const blocks = FIXTURES.sectionedWeekBlocks();
    assert.equal(moves.movedWords(moves.moveBy(blocks, "tk-s1", 1), "tk-s1", "down"), MOVE_WORDS.movedInSection("down", 2, 4, 3));
    assert.equal(moves.movedWords(moves.moveBy(blocks, "pt-s2", -1), "pt-s2", "up"), MOVE_WORDS.movedSection("up", 1, 4));
    assert.equal(moves.movedWords(moves.moveToSection(blocks, "lb-s1", "pt-s1"), "lb-s1", "to"), MOVE_WORDS.movedTo(1, 3, 3));
    const top = FIXTURES.syntheticWeekBlocks();
    assert.equal(moves.movedWords(moves.moveBy(top, "is-1", -1), "is-1", "up"), MOVE_WORDS.movedAtTop("up", top.findIndex((block) => block.id === "is-1"), top.length));
    assert.equal(MOVE_WORDS.movedInSection("up", 2, 4, 1), "Moved up: 2 of 4 in section 1");
  });

  test("a new section goes after the week's last section, untitled and empty; titled, the model accepts it", () => {
    for (const [name, blocks] of WEEKS) {
      const { blocks: next, id } = moves.addSection(blocks);
      const last = blocks.findLastIndex((block) => block.type === "part");
      assert.equal(next.findIndex((block) => block.id === id), last + 1, name);
      const section = next.find((block) => block.id === id);
      assert.deepEqual({ ...section, id: "x" }, { id: "x", type: "part", title: "", time: "", framing: [], blocks: [] });
      assert.match(id, /^pt-[a-z0-9]{10}$/);
      assert.ok(!accepts(next), "untitled, it is missing its title");
      assert.ok(accepts(next.map((block) => (block.id === id ? { ...block, title: "A section added" } : block))), name);
    }
    assert.deepEqual(moves.addSection([]).blocks.length, 1);
  });
});

// ---------------------------------------------------------------------------
// 2. The add menu
// ---------------------------------------------------------------------------

/** Each kind with a starting shape, filled as its form fills it: what the model needs of it. */
const FILLED = {
  source: (block) => ({ ...block, title: "A made-up piece", url: "https://example.com/added" }),
  reflection: (block) => ({ ...block, prompts: block.prompts.map((prompt) => ({ ...prompt, text: "What surprised you?" })) }),
  task: (block) => ({ ...block, title: "Try it once" }),
  linkBox: (block) => ({ ...block, label: "A link to your notes" }),
  writtenAnswer: (block) => ({ ...block, prompt: [{ type: "p", runs: [{ text: "Why does it matter?" }] }] }),
  text: (block) => ({ ...block, heading: "A heading", body: [{ type: "p", runs: [{ text: "Some words." }] }] }),
  outcomes: (block) => ({ ...block, items: ["Sort the made-up cards by colour."] }),
  inTheSession: (block) => ({ ...block, body: [{ type: "p", runs: [{ text: "We compare what each of us found." }] }] }),
  goFurther: (block) => ({
    ...block,
    items: [{ kind: "read", lead: "", title: "A made-up piece", url: "https://example.com/further", by: "", date: "", time: "", compute: "", why: [] }],
  }),
};

const EVERY_KIND = Object.keys(KIND_NAMES);
const fits = (type, where) => (where === "top" ? M.TOP_LEVEL_TYPES : M.PART_CHILD_TYPES).includes(type);

describe("2. the add menu", () => {
  test("every kind of block is in the add menu or named as never added, once each, with why", () => {
    const listed = ADD_GROUPS.flatMap((group) => group.kinds);
    assert.equal(new Set(listed).size, listed.length, "a kind listed twice");
    for (const type of EVERY_KIND) {
      const inMenu = listed.includes(type);
      const never = Object.hasOwn(NOT_IN_THE_ADD_MENU, type);
      assert.ok(inMenu !== never, `${type}: decide its place in the add menu (a group of ADD_GROUPS), or say why it is never added (NOT_IN_THE_ADD_MENU)`);
      if (inMenu) assert.ok(KIND_LINES[type], `${type}: its line under its name`);
      if (never) assert.ok(NOT_IN_THE_ADD_MENU[type].length > 20);
    }
    for (const type of [...listed, ...Object.keys(NOT_IN_THE_ADD_MENU)]) assert.ok(EVERY_KIND.includes(type), `${type} is no kind of block`);
  });

  test("the menu offers a kind in a place exactly when the model lets it sit there, it has a form and a shape to start from: both ways", () => {
    for (const forms of [() => true, () => false, (type) => type === "source" || type === "text", (type) => type === "outcomes"]) {
      for (const where of ["top", "section"]) {
        const offered = moves.offeredKinds(where, forms);
        for (const type of EVERY_KIND) {
          const expected = fits(type, where) && forms(type) && moves.hasStart(type) && ADD_GROUPS.some((group) => group.kinds.includes(type));
          assert.equal(offered.includes(type), expected, `${type} at the ${where}`);
        }
        const grouped = moves.addMenuOf(where, forms);
        assert.deepEqual(grouped.flatMap((group) => group.offers.map((offer) => offer.type)), offered, "grouped in the menu's order");
        assert.ok(grouped.every((group) => group.offers.length > 0), "an empty group is not drawn");
      }
    }
    // The kinds with a shape to start from, every kind given a form: a section offers eight, the top four (the
    // outcomes at the top only; In the session and Go further in both places).
    assert.deepEqual(moves.offeredKinds("section", () => true), ["source", "reflection", "task", "writtenAnswer", "linkBox", "text", "inTheSession", "goFurther"]);
    assert.deepEqual(moves.offeredKinds("top", () => true), ["text", "outcomes", "inTheSession", "goFurther"]);
  });

  test("every kind the kinds' own list gives a form, wherever it may sit, has a shape to start from", async () => {
    const { kindHasForm, EDITOR_KINDS } = await loadKindList();
    for (const type of EVERY_KIND) {
      if (!kindHasForm(type)) continue;
      if (Object.hasOwn(NOT_IN_THE_ADD_MENU, type)) continue;
      assert.ok(moves.hasStart(type), `${type} has a form now: decide what it starts as when it is added (STARTS in moves.ts)`);
    }
    assert.ok(Object.keys(EDITOR_KINDS).length >= 7);
  });

  test("what each kind starts as: new ids, empty, filled as its form fills it the model accepts it, in a section and at the top", () => {
    for (const where of ["section", "top"]) {
      for (const type of EVERY_KIND) {
        if (!moves.hasStart(type) || !fits(type, where)) {
          assert.equal(moves.startingBlock(type, where), null, `${type} at the ${where}`);
          continue;
        }
        const section = { id: "pt-start", type: "part", title: "Where it is added", time: "", framing: [], blocks: [], due: "dayBefore" };
        const block = moves.startingBlock(type, where, where === "section" ? section : null);
        assert.equal(block.type, type);
        for (const item of M.weekItems([block])) assert.match(item.id, new RegExp(`^${item.kind === "prompt" ? M.ID_PREFIX.prompt : M.ID_PREFIX[type]}-[a-z0-9]{10}$`));
        const week = where === "section" ? [{ ...section, blocks: [block] }] : [block];
        // Empty, the model does not take it yet: its checks say what is missing, or its reader would not keep it.
        assert.ok(!accepts(week), `${type}: empty, it is not a block the week can store yet`);
        const filled = FILLED[type](block);
        const filledWeek = where === "section" ? [{ ...section, blocks: [filled] }] : [filled];
        assert.ok(accepts(filledWeek), `${type} at the ${where}: ${why(filledWeek)}`);
      }
    }
    const inSection = { id: "pt-due", type: "part", title: "Due", time: "", framing: [], blocks: [], due: "atSession" };
    assert.equal(moves.startingBlock("writtenAnswer", "section", inSection).due, "atSession", "a written answer is due as its section is");
    assert.equal(moves.startingBlock("writtenAnswer", "section", { ...inSection, due: undefined }).due, "before", "or before the session");
    assert.equal(moves.startingBlock("source", "section").kind, "read");
    assert.equal(moves.startingBlock("reflection", "section").prompts.length, 1, "one empty question");
    assert.equal(moves.startingBlock("task", "section").closes, "tick");
    assert.deepEqual(moves.startingBlock("writtenAnswer", "section", inSection).boxes, [], "one box");
    assert.equal(moves.startingBlock("writtenAnswer", "section", inSection).words, null);
    assert.equal(moves.startingBlock("text", "section").role, "plain");
    assert.equal(moves.startingBlock("text", "top").role, "section", "never a second Why this week or Before the session");
  });

  test("a kind a week holds once is never offered, at any place, on a week that already holds one, and adding it there is refused; a week without one is offered it where it may sit", () => {
    let refused = 0;
    for (const [name, blocks] of WEEKS) {
      for (const place of moves.addLinePlaces(blocks)) {
        const where = place.sectionId === null ? "top" : "section";
        const anyWeek = moves.offeredKinds(where, () => true);
        const thisWeek = moves.offeredKinds(where, () => true, blocks);
        for (const type of anyWeek) {
          // The block it would start as, held to the list of kinds a week holds once (`heldOnce`), never a list of its own.
          const second = moves.holdsOneAlready(blocks, moves.startingBlock(type, where));
          assert.equal(thisWeek.includes(type), !second, `${name}: ${type} at ${JSON.stringify(place)}`);
          assert.deepEqual(moves.addMenuOf(where, () => true, blocks).flatMap((group) => group.offers.map((offer) => offer.type)), thisWeek);
          if (!second) continue;
          refused += 1;
          assert.equal(moves.addBlock(blocks, place, type), null, `${name}: a second ${type} is refused`);
        }
        assert.ok(thisWeek.every((type) => anyWeek.includes(type)), "the week only ever takes kinds away");
      }
    }
    assert.ok(refused > 0, "a fixture week holds the outcomes, so the rule is reached");
    // The outcomes: a week that holds them is offered them nowhere; the same week without them is offered them at
    // the top; once added, they are not offered again.
    const withThem = FIXTURES.syntheticWeekBlocks();
    assert.ok(withThem.some((block) => block.type === "outcomes"));
    for (const place of moves.addLinePlaces(withThem)) {
      assert.ok(!moves.offeredKinds(place.sectionId === null ? "top" : "section", () => true, withThem).includes("outcomes"), JSON.stringify(place));
    }
    const without = withThem.filter((block) => block.type !== "outcomes");
    assert.ok(moves.offeredKinds("top", () => true, without).includes("outcomes"));
    assert.ok(!moves.offeredKinds("section", () => true, without).includes("outcomes"), "still at the top only");
    const added = moves.addBlock(without, { sectionId: null, index: 0 }, "outcomes");
    assert.equal(added.blocks[0].type, "outcomes");
    assert.ok(!moves.offeredKinds("top", () => true, added.blocks).includes("outcomes"), "added once, not offered again");
    assert.equal(moves.addBlock(added.blocks, { sectionId: null, index: 1 }, "outcomes"), null);
    // A Text at the top starts as a section of the week's own, which a week holds any number of: still offered
    // beside its Why this week and its Before the session.
    assert.ok(withThem.some((block) => block.type === "text" && (block.role === "why" || block.role === "before")));
    assert.ok(moves.offeredKinds("top", () => true, withThem).includes("text"));
  });

  test("a block added goes exactly where it was asked for, every other block as it was", () => {
    for (const [name, blocks] of WEEKS) {
      for (const place of moves.addLinePlaces(blocks)) {
        const where = place.sectionId === null ? "top" : "section";
        for (const type of moves.offeredKinds(where, () => true, blocks)) {
          const { blocks: next, id } = moves.addBlock(blocks, place, type);
          const found = moves.findBlock(next, id);
          assert.equal(found.sectionId, place.sectionId, `${name}: ${type} at ${JSON.stringify(place)}`);
          assert.equal(found.index, place.index);
          assert.deepEqual(moves.remove(next, id), blocks);
        }
      }
    }
  });
});

let kindListModule = null;
/** The kinds' own list, with the kinds' and panels' stylesheets stood in. */
async function loadKindList() {
  if (kindListModule) return kindListModule;
  const { readFileSync } = await import("node:fs");
  const { walkSource } = await import("./lib/functionScan.mjs");
  const { dirname } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  const sheets = new Set();
  for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  const loader = createLoader({
    stubs: new Map([
      ["next/link", "export default function Link() { return null; }"],
      ["next/navigation", "export function useRouter() { return {}; }\nexport function usePathname() { return '/'; }\nexport function useSearchParams() { return new URLSearchParams(); }"],
      ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
    ]),
  });
  kindListModule = await loader.loadTs(join("features", "courses", "weekEditor", "kindList.ts"));
  return kindListModule;
}

// ---------------------------------------------------------------------------
// 3. Drawn and pressed
// ---------------------------------------------------------------------------

const { readFileSync } = await import("node:fs");
const { dirname } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { walkSource } = await import("./lib/functionScan.mjs");
const { makeHandRenderer, stubSource } = await import("./lib/handRenderer.mjs");

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const SHEETS = new Set();
for (const file of walkSource(SRC_DIR)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const PAGE_STUBS = [
  ["next/link", "export default function Link({ href, children }) { return children ?? null; }"],
  [
    "next/navigation",
    "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\nexport function usePathname() { return '/edit'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
  ],
  ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
  ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
];

/** Which kinds have a form, as the stand-in for the kinds' own list says: a test sets it. */
const FORMS = new Set();
globalThis.__weekEditorMovesForms = FORMS;
const HAND = "__weekEditorMovesHand";
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["./kindList", "export function kindHasForm(type) { return globalThis.__weekEditorMovesForms.has(type); }"],
    ...PAGE_STUBS,
  ]),
});
const AddLine = (await hand.loadTs(join("features", "courses", "weekEditor", "AddLine.tsx"))).default;
const RailFoot = (await hand.loadTs(join("features", "courses", "weekEditor", "RailFoot.tsx"))).default;
const BlockMenu = (await hand.loadTs(join("features", "courses", "weekEditor", "BlockMenu.tsx"))).default;

/** What a drawn piece handed the store and the page: every list, the block chosen with it, and what was chosen after. */
function spies() {
  const seen = { replaced: [], selected: [] };
  return {
    seen,
    replaceBlocks: (next, select) => seen.replaced.push({ next, select }),
    select: (id) => seen.selected.push(id),
  };
}
const NONE = { ticks: 0, answers: 0, sent: 0 };
const pressOf = (renderer, match) => renderer.elements().find((el) => el.type === "button" && match(el));
const saying = (words) => (el) => JSON.stringify(el.children).includes(`"${words}"`);
const named = (label) => (el) => el.props["aria-label"] === label;
/** Press, and let the page's own timers run (what is chosen is brought into view once it is drawn). */
async function press(renderer, button, event = {}) {
  assert.ok(button, "no such press");
  assert.notEqual(button.props.disabled, true, "the press is off");
  assert.notEqual(button.props["aria-disabled"], true, "the press is off");
  await button.props.onClick?.({ stopPropagation() {}, preventDefault() {}, ...event });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await renderer.settle();
}

describe("3. drawn and pressed", () => {
  const kept = {};
  /** Enough of a browser for the page's own timers and lookups, put back after each test. */
  const browser = () => {
    for (const name of ["window", "document"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = { setTimeout, clearTimeout };
    globalThis.document = { getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  };
  const restore = () => {
    for (const name of ["window", "document"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };
  const drawn = async (Component, props) => {
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(Component, props));
    return renderer;
  };
  const lineProps = (over) => ({
    sectionId: "pt-s1",
    index: 2,
    at: "foot",
    blocks: FIXTURES.sectionedWeekBlocks(),
    stored: FIXTURES.sectionedWeekBlocks(),
    countsOf: () => NONE,
    readOnly: false,
    ...over,
  });

  test("a section's foot: Add to section N, its menu of only what has a form and fits, and the kind chosen goes exactly there, chosen", async () => {
    browser();
    try {
      FORMS.clear();
      for (const type of ["source", "reflection", "text", "outcomes"]) FORMS.add(type);
      const spy = spies();
      const renderer = await drawn(AddLine, { ...lineProps(), ...spy });
      const foot = pressOf(renderer, saying(MOVE_WORDS.addToSection(1)));
      assert.equal(foot.props["aria-expanded"], false);
      await press(renderer, foot);
      const text = renderer.text();
      for (const words of ["To read or watch", "Reading", KIND_LINES.source, "To think", "Reflection", KIND_LINES.reflection, "Words", "Text", KIND_LINES.text, MOVE_WORDS.sectionFromRail]) {
        assert.ok(text.includes(words), `the menu says ${words}`);
      }
      for (const words of ["Task", "Link box", "Written answer", "Outcomes", "To do", "To hand in"]) assert.ok(!text.includes(words), `${words}: no form, or not in a section`);
      assert.equal(pressOf(renderer, saying(MOVE_WORDS.addToSection(1))).props["aria-expanded"], true);
      await press(renderer, pressOf(renderer, saying("Reading")));
      assert.equal(spy.seen.replaced.length, 1);
      const { next, select } = spy.seen.replaced[0];
      const found = moves.findBlock(next, select);
      assert.deepEqual([found.sectionId, found.index, found.block.type, found.block.title], ["pt-s1", 2, "source", ""]);
      assert.deepEqual(spy.seen.selected, [select], "chosen, and brought into view once drawn");
      assert.ok(!renderer.text().includes(MOVE_WORDS.sectionFromRail), "the menu closes");
    } finally {
      restore();
    }
  });

  test("between two blocks: only the space at rest, a + named Add a block here; with nothing that has a form, or read only, only the space", async () => {
    browser();
    try {
      FORMS.clear();
      FORMS.add("task");
      const spy = spies();
      const between = await drawn(AddLine, { ...lineProps({ sectionId: "pt-s3", index: 1, at: "between" }), ...spy });
      const plus = pressOf(between, named(MOVE_WORDS.addHere));
      assert.ok(plus, "a + named Add a block here");
      assert.ok(!between.text().includes(MOVE_WORDS.addToSection(3)), "between two blocks it has no words of its own");
      await press(between, plus);
      await press(between, pressOf(between, saying("Task")));
      const { next, select } = spy.seen.replaced[0];
      assert.deepEqual([moves.findBlock(next, select).sectionId, moves.findBlock(next, select).index], ["pt-s3", 1]);
      assert.equal(moves.findBlock(next, select).block.closes, "tick");

      FORMS.clear();
      const nothing = await drawn(AddLine, { ...lineProps({ at: "between" }), ...spies() });
      assert.equal(nothing.elements().filter((el) => el.type === "button").length, 0, "no kind has a form: nothing to press");
      FORMS.add("source");
      const held = await drawn(AddLine, { ...lineProps({ at: "between", readOnly: true }), ...spies() });
      assert.equal(held.elements().filter((el) => el.type === "button").length, 0, "read only: nothing to press");
    } finally {
      restore();
    }
  });

  test("at the week's top only a Text is offered, as a heading and words; an empty week shows its + at rest", async () => {
    browser();
    try {
      FORMS.clear();
      for (const type of ["source", "text", "task"]) FORMS.add(type);
      const spy = spies();
      const empty = await drawn(AddLine, { ...lineProps({ sectionId: null, index: 0, at: "gap", blocks: [], stored: [] }), ...spy });
      await press(empty, pressOf(empty, named(MOVE_WORDS.addHere)));
      assert.ok(!empty.text().includes("Reading") && empty.text().includes("Text"), empty.text());
      await press(empty, pressOf(empty, saying("Text")));
      const [{ next, select }] = spy.seen.replaced;
      assert.deepEqual(next.map((block) => [block.type, block.role]), [["text", "section"]]);
      assert.equal(next[0].id, select);
    } finally {
      restore();
    }
  });

  test("the add line asks about its own week: at the top of a week that holds the outcomes they are not offered; a week without them is", async () => {
    browser();
    try {
      FORMS.clear();
      for (const type of ["text", "outcomes"]) FORMS.add(type);
      const withThem = FIXTURES.syntheticWeekBlocks();
      const holds = await drawn(AddLine, { ...lineProps({ sectionId: null, index: 0, at: "between", blocks: withThem, stored: withThem }), ...spies() });
      await press(holds, pressOf(holds, named(MOVE_WORDS.addHere)));
      assert.ok(holds.text().includes("Text"), holds.text());
      assert.ok(!holds.text().includes(KIND_NAMES.outcomes), "a week holds its outcomes once");
      const without = withThem.filter((block) => block.type !== "outcomes");
      const spy = spies();
      const offers = await drawn(AddLine, { ...lineProps({ sectionId: null, index: 0, at: "between", blocks: without, stored: without }), ...spy });
      await press(offers, pressOf(offers, named(MOVE_WORDS.addHere)));
      await press(offers, pressOf(offers, saying(KIND_NAMES.outcomes)));
      const [{ next, select }] = spy.seen.replaced;
      assert.deepEqual([next[0].type, next[0].id], ["outcomes", select]);
    } finally {
      restore();
    }
  });

  test("a limit that is near is said at the section's foot and in the menu; at the limit adding there is off and the line says so", async () => {
    browser();
    try {
      FORMS.clear();
      FORMS.add("linkBox");
      let blocks = [{ id: "pt-l1", type: "part", title: "Full of links", time: "", framing: [], blocks: [] }];
      while (moves.roomIn(blocks, "pt-l1").count < L.maxPartBlocks - 2) blocks = moves.addBlock(blocks, { sectionId: "pt-l1", index: 0 }, "linkBox").blocks;
      const near = await drawn(AddLine, { ...lineProps({ sectionId: "pt-l1", index: L.maxPartBlocks - 2, blocks, stored: blocks }), ...spies() });
      assert.ok(near.text().includes(MOVE_WORDS.nearSection(L.maxPartBlocks - 2, L.maxPartBlocks)), near.text());
      await press(near, pressOf(near, saying(MOVE_WORDS.addToSection(1))));
      assert.equal(near.text().split(MOVE_WORDS.nearSection(L.maxPartBlocks - 2, L.maxPartBlocks)).length - 1, 2, "at the foot and in the menu");
      while (moves.roomIn(blocks, "pt-l1").count < L.maxPartBlocks) blocks = moves.addBlock(blocks, { sectionId: "pt-l1", index: 0 }, "linkBox").blocks;
      const full = await drawn(AddLine, { ...lineProps({ sectionId: "pt-l1", index: L.maxPartBlocks, blocks, stored: blocks }), ...spies() });
      assert.ok(full.text().includes(MOVE_WORDS.fullSection));
      assert.equal(pressOf(full, saying(MOVE_WORDS.addToSection(1))).props.disabled, true);
      const fullBetween = await drawn(AddLine, { ...lineProps({ sectionId: "pt-l1", index: 3, at: "between", blocks, stored: blocks }), ...spies() });
      assert.equal(pressOf(fullBetween, named(MOVE_WORDS.addHere)).props.disabled, true);
    } finally {
      restore();
    }
  });

  test("where an answered block was taken out: one quiet line with the count, and Put it back puts it back exactly and chooses it", async () => {
    browser();
    try {
      FORMS.clear();
      const stored = FIXTURES.sectionedWeekBlocks();
      const blocks = moves.remove(stored, "src-s2");
      const [item] = moves.takenOut(blocks, stored);
      const countsOf = (id) => (id === "src-s2" ? { ticks: 2, answers: 0, sent: 0 } : NONE);
      const spy = spies();
      const line = await drawn(AddLine, { ...lineProps({ sectionId: item.line.sectionId, index: item.line.index, blocks, stored, countsOf }), ...spy });
      assert.ok(line.text().includes(`“A second made-up piece” comes out when you save. 2 people have ticked it; the Save will ask first. ${MOVE_WORDS.asLastSaved}`), line.text());
      assert.ok(line.elements().some((el) => el.props?.id === moves.takenOutIdOf("src-s2")));
      await press(line, pressOf(line, saying(MOVE_WORDS.putBack)));
      assert.deepEqual(spy.seen.replaced[0].next, stored);
      assert.equal(spy.seen.replaced[0].select, "src-s2");
      assert.deepEqual(spy.seen.selected, ["src-s2"]);
      // Any other add line says nothing of it; nobody's work on it, no line.
      const elsewhere = await drawn(AddLine, { ...lineProps({ sectionId: "pt-s3", index: 4, blocks, stored, countsOf }), ...spies() });
      assert.ok(!elsewhere.text().includes("comes out"));
      const quiet = await drawn(AddLine, { ...lineProps({ sectionId: item.line.sectionId, index: item.line.index, blocks, stored }), ...spies() });
      assert.ok(!quiet.text().includes("comes out"), "nobody did anything with it");
      // Where its place is now full, the press is off with why beside it, never a press that does nothing.
      let full = blocks;
      while (moves.roomIn(full, "pt-s1").count < L.maxPartBlocks) full = moves.addBlock(full, { sectionId: "pt-s1", index: 0 }, "linkBox").blocks;
      const [fullItem] = moves.takenOut(full, stored);
      const offSpy = spies();
      const offLine = await drawn(AddLine, { ...lineProps({ sectionId: fullItem.line.sectionId, index: fullItem.line.index, blocks: full, stored, countsOf }), ...offSpy });
      const off = pressOf(offLine, saying(MOVE_WORDS.putBack));
      assert.equal(off.props["aria-disabled"], true);
      assert.equal(off.props.onClick, undefined);
      assert.ok(offLine.text().includes(MOVE_WORDS.fullSection), "why, beside it");
      const reason = offLine.elements().find((el) => el.props?.id === off.props["aria-describedby"]);
      assert.ok(JSON.stringify(reason.children).includes(MOVE_WORDS.fullSection), "and read with the press");
      // While somebody else holds the week, the line is said and nothing can be pressed.
      const held = await drawn(AddLine, { ...lineProps({ sectionId: item.line.sectionId, index: item.line.index, blocks, stored, countsOf, readOnly: true }), ...spies() });
      assert.ok(held.text().includes("comes out"));
      assert.equal(pressOf(held, saying(MOVE_WORDS.putBack)), undefined);
    } finally {
      restore();
    }
  });

  test("Escape closes the add menu without clearing what is chosen on the page", async () => {
    browser();
    try {
      FORMS.clear();
      FORMS.add("source");
      const renderer = await drawn(AddLine, { ...lineProps(), ...spies() });
      await press(renderer, pressOf(renderer, saying(MOVE_WORDS.addToSection(1))));
      assert.ok(renderer.text().includes(MOVE_WORDS.sectionFromRail));
      const place = renderer.elements().find((el) => typeof el.props?.onKeyDown === "function" && el.type === "div");
      let stopped = false;
      place.props.onKeyDown({ key: "Escape", stopPropagation: () => (stopped = true) });
      await renderer.settle();
      assert.ok(stopped, "the page's own Escape (clear what is chosen) is not reached");
      assert.ok(!renderer.text().includes(MOVE_WORDS.sectionFromRail));
    } finally {
      restore();
    }
  });

  test("the rail's foot: Add a section puts an untitled section after the last one and chooses it; near and at the top's limit, said", async () => {
    browser();
    try {
      const spy = spies();
      const blocks = FIXTURES.syntheticWeekBlocks();
      const foot = await drawn(RailFoot, { blocks, readOnly: false, ...spy });
      await press(foot, pressOf(foot, saying(MOVE_WORDS.addSection)));
      const [{ next, select }] = spy.seen.replaced;
      assert.equal(next.findIndex((block) => block.id === select), blocks.findLastIndex((block) => block.type === "part") + 1);
      assert.equal(next.find((block) => block.id === select).title, "");
      assert.deepEqual(spy.seen.selected, [select]);
      let top = [];
      while (top.length < L.maxWeekBlocks - 1) top = moves.addSection(top).blocks;
      const near = await drawn(RailFoot, { blocks: top, readOnly: false, ...spies() });
      assert.ok(near.text().includes(MOVE_WORDS.nearTop(L.maxWeekBlocks - 1, L.maxWeekBlocks)));
      top = moves.addSection(top).blocks;
      const full = await drawn(RailFoot, { blocks: top, readOnly: false, ...spies() });
      assert.ok(full.text().includes(MOVE_WORDS.fullTop));
      assert.equal(pressOf(full, saying(MOVE_WORDS.addSection)).props.disabled, true);
      const held = await drawn(RailFoot, { blocks, readOnly: true, ...spies() });
      assert.equal(pressOf(held, saying(MOVE_WORDS.addSection)).props.disabled, true, "read only: off");
    } finally {
      restore();
    }
  });
});

describe("3b. the block's menu and the section's", () => {
  const kept = {};
  const browser = () => {
    for (const name of ["window", "document"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = { setTimeout, clearTimeout };
    globalThis.document = { getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  };
  const restore = () => {
    for (const name of ["window", "document"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };
  /** The menu of `blockId`, drawn and opened. */
  async function opened(blockId, over = {}) {
    const spy = spies();
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(
      createElement(BlockMenu, { blockId, blocks: FIXTURES.sectionedWeekBlocks(), countsOf: () => NONE, readOnly: false, ...spy, ...over }),
    );
    const more = renderer.elements().find((el) => el.props?.id === moves.moreIdOf(blockId));
    if (!more.props.disabled) await press(renderer, more);
    return { renderer, spy, more };
  }
  const item = (renderer, words) => pressOf(renderer, saying(words));

  test("a block's menu: Move to every other section by its number, everybody's work goes too; Move up and down off at the ends; Duplicate; Remove", async () => {
    browser();
    try {
      const { renderer, more } = await opened("src-s1");
      assert.equal(more.props["aria-label"], MOVE_WORDS.moreForBlock);
      const text = renderer.text();
      for (const words of [MOVE_WORDS.moveTo, "Section 2", "Section 3", "Section 4", MOVE_WORDS.workGoesToo, MOVE_WORDS.moveUp, MOVE_WORDS.moveDown, MOVE_WORDS.duplicate, MOVE_WORDS.remove]) {
        assert.ok(text.includes(words), `says ${words}`);
      }
      assert.ok(!item(renderer, "Section 1"), "not its own section");
      assert.equal(item(renderer, MOVE_WORDS.moveUp).props["aria-disabled"], true, "first in its section: off, and still reached by the keyboard");
      assert.equal(item(renderer, MOVE_WORDS.moveUp).props.disabled, undefined);
      assert.equal(item(renderer, MOVE_WORDS.moveUp).props.onClick, undefined, "a press that is off does nothing");
      assert.notEqual(item(renderer, MOVE_WORDS.moveDown).props["aria-disabled"], true);
      assert.ok(!text.includes(MOVE_WORDS.dueOff));
    } finally {
      restore();
    }
  });

  test("each press is one new list through the store, the block chosen: moved keeps its ids, a copy has new ones, a removal chooses nothing", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      let { renderer, spy } = await opened("src-s1");
      await press(renderer, item(renderer, "Section 3"));
      assert.deepEqual(spy.seen.replaced, [{ next: moves.moveToSection(blocks, "src-s1", "pt-s3"), select: "src-s1" }]);
      assert.ok(!renderer.text().includes(MOVE_WORDS.moveTo), "the menu closes");

      ({ renderer, spy } = await opened("src-s1"));
      await press(renderer, item(renderer, MOVE_WORDS.moveDown));
      assert.deepEqual(spy.seen.replaced, [{ next: moves.moveBy(blocks, "src-s1", 1), select: "src-s1" }]);

      ({ renderer, spy } = await opened("rs-s1"));
      await press(renderer, item(renderer, MOVE_WORDS.duplicate));
      const [{ next, select }] = spy.seen.replaced;
      assert.notEqual(select, "rs-s1");
      assert.deepEqual(moves.remove(next, select), blocks, "the copy, straight after it, and nothing else");
      assert.equal(moves.findBlock(next, select).index, 1);
      assert.deepEqual(spy.seen.selected, [select]);

      ({ renderer, spy } = await opened("lb-s1"));
      await press(renderer, item(renderer, MOVE_WORDS.remove));
      assert.deepEqual(spy.seen.replaced, [{ next: moves.remove(blocks, "lb-s1"), select: null }]);
    } finally {
      restore();
    }
  });

  test("a section's menu: Move up and Move down among the sections, and Remove; no Move to, no Duplicate", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const { renderer, spy, more } = await opened("pt-s1");
      assert.equal(more.props["aria-label"], MOVE_WORDS.moreForSection);
      const text = renderer.text();
      assert.ok(!text.includes(MOVE_WORDS.moveTo) && !text.includes(MOVE_WORDS.duplicate) && !text.includes(MOVE_WORDS.workGoesToo));
      assert.equal(item(renderer, MOVE_WORDS.moveUp).props["aria-disabled"], true, "the first section");
      await press(renderer, item(renderer, MOVE_WORDS.moveDown));
      assert.deepEqual(spy.seen.replaced[0].next.map((block) => block.id), ["tx-s1", "pt-s2", "pt-s1", "pt-s3", "pt-s4"]);
      const last = await opened("pt-s4");
      assert.equal(item(last.renderer, MOVE_WORDS.moveDown).props["aria-disabled"], true, "the last section");
      await press(last.renderer, item(last.renderer, MOVE_WORDS.remove));
      assert.deepEqual(last.spy.seen.replaced[0].next, moves.remove(blocks, "pt-s4"));
    } finally {
      restore();
    }
  });

  test("a written answer people have sent: a section due another way is offered off, said why; Why this week has no Move to and no Duplicate", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks().map((block) => (block.id === "pt-s2" ? { ...block, due: "atSession" } : block));
      const countsOf = (id) => (id === "wa-s1" ? { ticks: 0, answers: 3, sent: 3 } : NONE);
      const { renderer } = await opened("wa-s1", { blocks, countsOf });
      assert.equal(item(renderer, "Section 2").props["aria-disabled"], true);
      assert.ok(JSON.stringify(item(renderer, "Section 2").children).includes(MOVE_WORDS.dueOffLine), "its reason is the item's own line, read with it");
      assert.notEqual(item(renderer, "Section 1").props["aria-disabled"], true);
      assert.ok(renderer.text().includes(MOVE_WORDS.dueOff));
      const why = await opened("tx-s1");
      assert.ok(!why.renderer.text().includes(MOVE_WORDS.moveTo), "a Why this week cannot sit in a section");
      assert.equal(item(why.renderer, MOVE_WORDS.duplicate).props["aria-disabled"], true);
      assert.ok(why.renderer.text().includes(MOVE_WORDS.heldOnce));
    } finally {
      restore();
    }
  });

  test("while somebody else holds the week the menu cannot be opened; Escape closes it without clearing what is chosen", async () => {
    browser();
    try {
      const held = await opened("src-s1", { readOnly: true });
      assert.equal(held.more.props.disabled, true);
      const { renderer } = await opened("src-s1");
      const root = renderer.elements().find((el) => el.type === "div" && typeof el.props.onKeyDown === "function");
      let stopped = false;
      root.props.onKeyDown({ key: "Escape", stopPropagation: () => (stopped = true) });
      await renderer.settle();
      assert.ok(stopped);
      assert.ok(!renderer.text().includes(MOVE_WORDS.moveTo));
    } finally {
      restore();
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The page draws an add line at every place the moves name
// ---------------------------------------------------------------------------

describe("4. the add lines the page draws are the places the moves know", () => {
  const drawnAt = [];
  globalThis.__weekEditorMovesLines = drawnAt;
  const page = createLoader({
    stubs: new Map([
      ["./AddLine", "export default function AddLine(p) { globalThis.__weekEditorMovesLines.push(`${p.sectionId}:${p.index}:${p.at}`); return null; }"],
      ...PAGE_STUBS,
    ]),
  });
  const weekEditor = page.loadTs(join("features", "courses", "weekEditor", "WeekEditor.tsx"));
  const data = (blocks) => ({
    runId: "run-moves",
    weekId: "w01",
    weekNumber: 1,
    totalWeeks: 6,
    courseName: "A made-up course",
    termLabel: "A made-up term",
    shownCrest: null,
    weeksHref: "/weeks",
    stored: { title: "A made-up week", summary: "", blocks, mark: "mark" },
    facts: { published: false, ready: false, ownerUid: null },
    owners: [],
    counts: {},
    lock: { state: "free" },
    publicPage: { drawsWeeks: false },
    limits: { weekTitle: 120, sectionTitle: 120 },
    readyEmails: [],
  });

  test("every week fixture, each with something taken out, and the shapes a week's top can take: the page's places are addLinePlaces, and every line for something taken out is one of them", async () => {
    const WeekEditor = (await weekEditor).default;
    const sectioned = FIXTURES.sectionedWeekBlocks();
    const shapes = [
      ...WEEKS.map(([, blocks]) => blocks),
      [],
      sectioned.filter((block) => block.type === "part"),
      [...sectioned, { id: "is-end", type: "inTheSession", body: [{ type: "p", runs: [{ text: "At the end." }] }], beforeYouCome: [] }],
      ...WEEKS.flatMap(([, blocks]) => M.allBlocks(blocks).slice(0, 12).map((block) => moves.remove(blocks, block.id))),
    ];
    for (const blocks of shapes) {
      drawnAt.length = 0;
      renderToStaticMarkup(createElement(WeekEditor, { data: data(blocks) }));
      const places = moves.addLinePlaces(blocks).map((place) => `${place.sectionId}:${place.index}:${place.at}`);
      assert.deepEqual([...drawnAt].sort(), [...places].sort(), JSON.stringify(blocks.map((block) => block.id)));
    }
  });
});
