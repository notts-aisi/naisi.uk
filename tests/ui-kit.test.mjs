/**
 * THE SHARED KIT'S ONE WAY TO DO EACH SMALL THING (run via `npm test`).
 *
 * Each of these happens on nearly every page, and each has one component in
 * `src/components/ui`. The register below names them; every one is drawn
 * here, without a browser, and held to what it promises:
 *
 * 1. THE PILL (`Chip`, and `Badge` its alias). One line, always: the label
 *    is cut with an ellipsis inside a cap of 14rem or its box, never wrapped
 *    and never clipped; every word stays in the page, and in `title` once
 *    the label is long enough to be cut (`MAY_BE_CUT_FROM`, with its
 *    working); a focused pill lifts the cap. `keepWhole` draws a pill as
 *    pills were drawn before, for a name with nowhere else to be read, and
 *    every use of it is listed here as a debt. Tones from the tokens, an
 *    optional icon (hidden from assistive technology) and an optional count.
 * 2. WHO GETS AN EMAIL (`src/lib/words/emails.ts`, `EmailedLine`). The
 *    button's "and email N people" and the line's words for nought, one and
 *    many, from one module; nobody emailed is said in words; and the rule
 *    that the count is the sending route's is written where callers read it.
 * 3. ASKING BEFORE ACTING (`ConfirmDialog`). On `Modal`, so focus is held and
 *    handed back and Escape and Back close it, except while busy; a question
 *    for a title, the facts, the "Emails" fact and the button from the same
 *    count; the quiet button first on a laptop and the one that acts first
 *    on a phone; an optional reason box; a press that acts once however
 *    often it is pressed; nothing offered when there is nothing to offer.
 * 4. CHOOSING ONE OF SEVERAL (`ChoiceSheet`). The same answers in the same
 *    order as a sheet and as a menu, each at least 44px, the chosen one
 *    marked by more than colour, the note handed over with the answer. The
 *    laptop menu's keys and its leaving are driven with stand-in elements:
 *    what is proved, and what only a browser can prove, is said there.
 * 5. THE EMPTY STATE (`EmptyState`), a sentence, an optional second line and
 *    an optional action, in a page size and an in-card size.
 * 6. SAVING AND LOADING (`SavedFlash`, `SkeletonRows`): "Saved" and the time
 *    in London beside what was saved; a failure that names no cause unless
 *    the caller knows it; every screen that used the line before reading as
 *    it did; and a list's shape standing in while it loads.
 * 7. ON A PHONE every control these draw is 44px or more, and every new
 *    stylesheet ends with its phone block.
 * 8. THE PLACES MOVED ONTO THE KIT stay on it: the events update asks in the
 *    site's dialog with the sending route's own count, the mailing list's
 *    channel pill is the kit's pill, and the membership list's empty line is
 *    the kit's empty state.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const read = (...parts) => readFileSync(join(SRC, ...parts), "utf8");

const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const SHEETS = [
  "./Chip.module.css",
  "./EmailedLine.module.css",
  "./EmptyState.module.css",
  "./SavedFlash.module.css",
  "./Skeleton.module.css",
  "./Button.module.css",
  "./Input.module.css",
  "./ConfirmDialog.module.css",
  "./ChoiceSheet.module.css",
];

/**
 * `Modal` drawn as its content: open, it renders its children (handing a
 * function child the suite's own `dismiss`), and it keeps the last props it
 * was given so a test can read what the dialog asked of it.
 */
const KIT = "__uiKitSuite";
globalThis[KIT] = { modal: null, dismissed: 0 };
const MODAL = `export default function Modal(props) {
  const kit = globalThis["${KIT}"];
  kit.modal = props;
  if (!props.open) return null;
  return typeof props.children === "function" ? props.children(() => { kit.dismissed += 1; }) : props.children;
}`;

const { loadTs } = createLoader({ stubs: new Map([...SHEETS.map((sheet) => [sheet, STYLES]), ["./Modal", MODAL]]) });

const words = await loadTs("lib/words/emails.ts");
const chipModule = await loadTs("components/ui/Chip.tsx");
const { default: Chip, plainText } = chipModule;
const { default: Badge } = await loadTs("components/ui/Badge.tsx");
const { default: EmailedLine } = await loadTs("components/ui/EmailedLine.tsx");
const { default: EmptyState } = await loadTs("components/ui/EmptyState.tsx");
const saved = await loadTs("components/ui/SavedFlash.tsx");
const { SkeletonRows } = await loadTs("components/ui/Skeleton.tsx");
const confirm = await loadTs("components/ui/ConfirmDialog.tsx");
const choice = await loadTs("components/ui/ChoiceSheet.tsx");
const broadcast = await loadTs("features/events/broadcastCount.ts");

const draw = (type, props, ...children) => renderToStaticMarkup(createElement(type, props, ...children));
/** The words a reader sees, tags gone and entities read. */
const textOf = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Every file under src with the extension, as a path relative to src. */
function sourceFiles(extension, dir = SRC, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(extension, full, out);
    else if (name.endsWith(extension)) out.push(relative(SRC, full).split(sep).join("/"));
  }
  return out;
}

/** Blank the comments of a stylesheet, so a rule written about is not a rule. */
const cssOf = (...parts) => read(...parts).replace(/\/\*[\s\S]*?\*\//g, " ");
/** The declarations of the first rule whose selector is exactly `selector`, outside any @media. */
function ruleOf(css, selector) {
  const top = css.split(/@media/)[0];
  const at = top.search(new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`));
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = top.indexOf("{", at + 1);
  return top.slice(open + 1, top.indexOf("}", open));
}

/** Every element in a React element tree, depth first. */
function* elementsIn(node) {
  if (Array.isArray(node)) {
    for (const each of node) yield* elementsIn(each);
    return;
  }
  if (!isValidElement(node)) return;
  yield node;
  yield* elementsIn(node.props.children);
}

/** A name long enough to need cutting: eighty characters, the most a group's name may hold. */
const LONG = "Long group name ".repeat(5).trim().padEnd(80, "x");

// ---------------------------------------------------------------------------
// The register: one component for each small thing
// ---------------------------------------------------------------------------

const REGISTER = {
  "components/ui/Chip.tsx": "the pill, every pill on the site; Badge is its alias",
  "components/ui/ConfirmDialog.tsx": "asking before acting: a dialog on a laptop, a sheet on a phone",
  "components/ui/ChoiceSheet.tsx": "choosing one of several answers: a menu on a laptop, a sheet on a phone",
  "components/ui/EmptyState.tsx": "what an empty list or page says",
  "components/ui/EmailedLine.tsx": "who gets an email, as the line beside the press",
  "lib/words/emails.ts": "who gets an email, in words: the button's suffix, the line, the dialog's fact",
  "components/ui/SavedFlash.tsx": "saving: the line beside what was saved",
  "components/ui/Skeleton.tsx": "loading: the shape that stands in, for a block or a list",
  "components/ui/SegmentedControl.tsx": "a control with several states shown at once, one press picks",
  "components/ui/Select.tsx": "a value from a list in a form",
  // ADDED (December 2026).
  "components/ui/Input.tsx": "a field to type into, and the search box drawn from it (SearchInput)",
};

describe("the register", () => {
  test("every component it names exists and carries a reason", () => {
    for (const [path, why] of Object.entries(REGISTER)) {
      assert.ok(existsSync(join(SRC, path)), `${path} is in the register but not in src`);
      assert.ok(why.length > 10, `${path}: needs a written reason`);
    }
  });

  test("a choice is a choice, never a cycle: the controls for it show every state at once", () => {
    // SegmentedControl is native radios under the hood; Select is the native
    // select. Neither changes its value on a press without showing the others.
    const segmented = read("components", "ui", "SegmentedControl.tsx");
    assert.match(segmented, /role="radiogroup"/);
    assert.match(segmented, /type="radio"/);
    assert.match(read("components", "ui", "Select.tsx"), /<select\b/);
  });
});

// ---------------------------------------------------------------------------
// 1. The pill
// ---------------------------------------------------------------------------

describe("the pill", () => {
  test("the words sit in their own label; a short label carries no title repeating itself", () => {
    const html = draw(Chip, { tone: "success" }, "Coming");
    assert.equal(html, '<span class="chip md success"><span class="label">Coming</span></span>');
  });

  test("a long label keeps every word in the page and in its title, for the reader the ellipsis hides them from", () => {
    const html = draw(Chip, {}, LONG);
    assert.ok(html.includes(`title="${LONG}"`), "the full words are not on hover");
    assert.equal(textOf(html), LONG, "the words were shortened in the page, not by the stylesheet");
  });

  test("the title starts where a label can be cut at the pill's widest, and carries the count", () => {
    const { MAY_BE_CUT_FROM } = chipModule;
    assert.equal(MAY_BE_CUT_FROM, 23, "the threshold moved without its working in Chip.tsx moving with it");
    const fits = "x".repeat(MAY_BE_CUT_FROM - 1);
    const cut = "x".repeat(MAY_BE_CUT_FROM);
    assert.doesNotMatch(draw(Chip, {}, fits), /title=/);
    assert.match(draw(Chip, {}, cut), new RegExp(`title="${cut}"`));
    assert.match(draw(Chip, { count: 4 }, cut), new RegExp(`title="${cut} 4"`));
    // The working, held: 22 of the widest letters (8.5px at 12px) beside a dot
    // (6px and a 6px gap) fit inside 14rem less the lines and the padding.
    const forWords = 224 - 2 * (0.55 * 16 - 1) - 2 - 12;
    assert.ok((MAY_BE_CUT_FROM - 1) * 8.5 <= forWords, "a label below the threshold can be cut at the cap");
  });

  test("words written in two pieces still make one title; an element label makes none unless one is given", () => {
    assert.match(draw(Chip, {}, 31, " people are waiting for a place"), /title="31 people are waiting for a place"/);
    assert.equal(plainText(["a", null, false, 2]), "a2");
    assert.equal(plainText(createElement("em", null, "x")), null);
    assert.doesNotMatch(draw(Chip, {}, createElement("em", null, LONG)), /title=/);
    assert.match(draw(Chip, { title: "Every word of it" }, createElement("em", null, "x")), /title="Every word of it"/);
  });

  test("the caller's own title wins", () => {
    assert.match(draw(Chip, { title: "Subscribed to the newsletter" }, "Subscribed"), /title="Subscribed to the newsletter"/);
  });

  test("an icon is decoration, before the words; a count follows them; a dot is still drawn", () => {
    const icon = createElement("svg", { viewBox: "0 0 24 24" });
    const html = draw(Chip, { tone: "accent", icon, count: 9, dot: true }, "Review");
    assert.match(
      html,
      /^<span class="chip md accent"><span class="dot" aria-hidden="true"><\/span><span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24"><\/svg><\/span><span class="label">Review<\/span><span class="count">9<\/span><\/span>$/,
    );
    assert.match(draw(Chip, { count: 0 }, "Waiting"), /<span class="count">0<\/span>/, "nought is a count");
    assert.doesNotMatch(draw(Chip, { count: null }, "Waiting"), /count/);
  });

  test("keeping the words whole draws the pill as every pill was drawn before: words straight inside, wrapping, never cut, no title", () => {
    assert.equal(draw(Chip, { tone: "accent", keepWhole: true }, LONG), `<span class="chip md accent whole">${LONG}</span>`);
    assert.equal(draw(Chip, { size: "sm", keepWhole: true, dot: true }, "A name"), '<span class="chip sm neutral whole"><span class="dot" aria-hidden="true"></span>A name</span>');
    assert.equal(draw(Badge, { tone: "accent", keepWhole: true }, LONG), draw(Chip, { tone: "accent", size: "md", keepWhole: true }, LONG));
    const whole = ruleOf(cssOf("components", "ui", "Chip.module.css"), ".whole");
    assert.match(whole, /max-width: none;/);
    assert.match(whole, /white-space: normal;/);
    assert.match(read("components", "ui", "Chip.tsx"), /ONLY for a label\s+\* that is the only copy of a name on its screen/);
  });

  test("every tone the pages use is a class the stylesheet draws from the tokens", () => {
    const css = cssOf("components", "ui", "Chip.module.css");
    for (const tone of ["neutral", "accent", "success", "warning", "danger", "live", "outline"]) {
      assert.match(draw(Chip, { tone }, "Words"), new RegExp(`class="chip md ${tone}"`));
      const body = ruleOf(css, `.${tone}`);
      assert.match(body, /color: var\(--color-[a-z-]+\);/, `.${tone} does not take its colour from a token`);
      assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|rgba?\(/i, `.${tone} types a colour of its own`);
    }
    assert.match(ruleOf(css, ".outline"), /border-style: dashed;/, "the mark beside a status is dashed");
  });

  test("one line, always: capped at 14rem or its box, cut with an ellipsis, never wrapped", () => {
    const css = cssOf("components", "ui", "Chip.module.css");
    const chip = ruleOf(css, ".chip");
    assert.match(chip, /max-width: min\(14rem, 100%\);/);
    assert.match(chip, /white-space: nowrap;/);
    const label = ruleOf(css, ".label");
    for (const rule of [/overflow: hidden;/, /text-overflow: ellipsis;/, /white-space: nowrap;/, /min-width: 0;/]) assert.match(label, rule);
    const outsideWhole = css.replace(/\.whole \{[^}]*\}/, " ");
    assert.doesNotMatch(outsideWhole, /white-space: normal|overflow-wrap|word-break/, "something other than keepWhole lets a pill's words wrap again");
  });

  test("a pill that takes focus shows its full words while it holds it", () => {
    const css = cssOf("components", "ui", "Chip.module.css");
    assert.match(css, /\.chip:focus-visible \{[^}]*max-width: none;/);
    assert.match(css, /\.chip:focus-visible \.label \{[^}]*overflow: visible;/);
  });

  test("every pill that keeps its words whole is a name with nowhere else to be read, listed here as a debt", () => {
    const KEEP_WHOLE = {
      "app/(app)/dashboard/ForYou.tsx": "the course's name on a member's Home card; the card and the event page it opens show it nowhere else",
      "features/events/SignupRequests.tsx": "who is asking: their course and group, nowhere else on the request; the at-the-door organiser reads it on a phone",
      "features/admin/memberNotes/PersonNotes.tsx": "\"From <course>\" on a note, the only place the note's course is named",
      "features/admin/ProjectCard.tsx": "each member's name (or address) on a project's card, written nowhere else on it",
      "features/tasks/components/TaskCard.tsx": "a task's project name on its card, written nowhere else on it",
      "features/tasks/components/TaskDetailModal.tsx": "the project's name for a reader who cannot edit the task, the only copy in the panel",
      "features/courses/AllocationBoard.tsx": "\"Facilitates <group>\" on a person's card, the only place that group is named on the card",
      "features/courses/RunEditor.tsx": "\"Spawned from <template>\", the only place the course template's name is shown",
      "app/(public)/courses/[courseId]/apply/page.tsx": "a run's label above the apply form, an admin's handle shown nowhere else on the page",
    };
    const found = {};
    for (const file of sourceFiles(".tsx")) {
      if (file.startsWith("components/ui/")) continue;
      const uses = (readFileSync(join(SRC, file), "utf8").match(/\skeepWhole(?=[\s/>])/g) ?? []).length;
      if (uses > 0) found[file] = uses;
    }
    assert.deepEqual(Object.keys(found).sort(), Object.keys(KEEP_WHOLE).sort(), "a pill keeps its words whole without being listed here as a debt, or a listed one no longer does");
    for (const [file, count] of Object.entries(found)) assert.equal(count, 1, `${file}: more than one whole-words pill`);
    for (const [file, why] of Object.entries(KEEP_WHOLE)) assert.ok(why.length > 30, `${file}: needs its reason`);
  });

  test("a course's short name on the application review screen stays whole: today that screen draws its own pill, and the day it draws the kit's, the name is kept whole", () => {
    const file = join(SRC, "features", "applications", "review", "ReviewScreen.tsx");
    const code = readFileSync(file, "utf8");
    const kitPill = /from "@\/components\/ui\/(Chip|Badge)"/.test(code);
    // Every pill there whose words start with a course's short name.
    const pills = [...code.matchAll(/<(Chip|Badge)\b([^>]*)>\s*\{[^}]*shortName\}/g)];
    assert.ok(pills.length >= 3, "the review screen's course-name pills were not found: this test no longer reads that screen");
    if (!kitPill) {
      assert.match(code, /import \{[^}]*\bChip\b[^}]*\} from "\.\/parts";/, "the review screen's pill is neither its own nor the kit's");
      return;
    }
    for (const [tag, , props] of pills) assert.match(props, /\skeepWhole\b/, `a course's short name is cut on the review screen: ${tag.slice(0, 80)}`);
  });

  test("Badge is the same pill", () => {
    assert.equal(draw(Badge, { tone: "warning" }, "Offered"), draw(Chip, { tone: "warning", size: "md" }, "Offered"));
  });

  test("the usage rules are written where the next person will read them", () => {
    const source = read("components", "ui", "Chip.tsx");
    assert.match(source, /Never the only copy of a name/);
    assert.match(source, /Never colour alone/);
    assert.match(source, /One or two words/);
  });
});

// ---------------------------------------------------------------------------
// 2. Who gets an email
// ---------------------------------------------------------------------------

describe("who gets an email, in words", () => {
  test("the button's suffix for nought, one and many", () => {
    assert.equal(words.emailSuffix(0), "");
    assert.equal(words.emailSuffix(1), "and email 1 person");
    assert.equal(words.emailSuffix(1, "  Ada  "), "and email Ada");
    assert.equal(words.emailSuffix(3), "and email 3 people");
    assert.equal(words.emailSuffix(3, "Ada"), "and email 3 people", "a name is for one person only");
    assert.equal(words.emailSuffix(1, "   "), "and email 1 person", "a blank name is no name");
  });

  test("a whole label, and the action alone when nobody is emailed", () => {
    assert.equal(words.withEmails("Move them", 3), "Move them and email 3 people");
    assert.equal(words.withEmails("Offer to cover", 1, "Ada"), "Offer to cover and email Ada");
    assert.equal(words.withEmails("Save the note", 0), "Save the note");
  });

  test("the line under a form says nobody in words", () => {
    assert.equal(words.emailedLine(0), "Nobody is emailed.");
    assert.equal(words.emailedLine(1), "1 person is emailed.");
    assert.equal(words.emailedLine(1, "Ada"), "Ada is emailed.");
    assert.equal(words.emailedLine(12), "12 people are emailed.");
  });

  test("the dialog's fact lists names only when there is one for everybody counted", () => {
    assert.equal(words.emailsFact(0, ["Ada"]), "Nobody is emailed.");
    assert.equal(words.emailsFact(1, ["Ada"]), "Ada.");
    assert.equal(words.emailsFact(1), "1 person.");
    assert.equal(words.emailsFact(2, ["Ada", "Ben"]), "2 people: Ada and Ben.");
    assert.equal(words.emailsFact(3, ["Ada", "Ben", "Cy"]), "3 people: Ada, Ben and Cy.");
    assert.equal(words.emailsFact(3, ["Ada", "Ben"]), "3 people.", "a short list would disagree with the count");
    assert.equal(words.emailsFact(2, ["Ada", ""]), "2 people.", "a blank name is not a name");
  });

  test("a count that is not a whole number of at least nought never claims anybody", () => {
    for (const odd of [Number.NaN, -2, Number.POSITIVE_INFINITY]) {
      assert.equal(words.emailSuffix(odd), "");
      assert.equal(words.emailedLine(odd), "Nobody is emailed.");
    }
    assert.equal(words.emailSuffix(2.7), "and email 2 people");
    assert.equal(words.peopleWords(1), "1 person");
  });

  test("the line draws the same words, and a description of who only when somebody is emailed", () => {
    assert.equal(draw(EmailedLine, { count: 0 }), '<p class="line">Nobody is emailed.</p>');
    assert.equal(draw(EmailedLine, { count: 0, who: "Everybody in the group" }), '<p class="line">Nobody is emailed.</p>');
    assert.equal(draw(EmailedLine, { count: 8, who: "Everybody in the group" }), '<p class="line">Everybody in the group</p>');
    assert.equal(draw(EmailedLine, { count: 8 }), '<p class="line">8 people are emailed.</p>');
    assert.equal(draw(EmailedLine, { count: 1, name: "Ada" }), '<p class="line">Ada is emailed.</p>');
  });

  test("the words module imports nothing, so a route and a page say them alike", () => {
    assert.doesNotMatch(read("lib", "words", "emails.ts"), /^\s*import\b/m);
  });
});

// ---------------------------------------------------------------------------
// 3. Asking before acting
// ---------------------------------------------------------------------------

/** The dialog drawn, and its content as a tree whose presses can be made. */
function ask(props) {
  globalThis[KIT].modal = null;
  const html = draw(confirm.default, { open: true, onClose: () => {}, onConfirm: () => {}, ...props });
  const modal = globalThis[KIT].modal;
  return { html, modal, tree: () => modal.children(() => (globalThis[KIT].dismissed += 1)) };
}

describe("asking before acting", () => {
  test("it is Modal's sheet: a dialog on a laptop, from the bottom on a phone, named by its question", () => {
    const { modal } = ask({ title: "Archive this group?", confirmLabel: "Archive the group" });
    assert.equal(modal.sheet, true);
    assert.equal(modal.width, "sm");
    assert.equal(modal.ariaLabel, "Archive this group?");
    assert.equal(typeof modal.children, "function", "the dialog does not close through Modal's history-aware dismiss");
  });

  test("the question, the facts, who is emailed, and the two buttons with the safe one first", () => {
    const { html } = ask({
      title: "Move them to the other group for good?",
      facts: [
        { label: "Changes", value: "From next week they are due at the other group." },
        { label: "Stays", value: "Their sessions so far and their work." },
      ],
      emails: { count: 3, names: ["Ada", "Ben", "Cy"] },
      confirmLabel: "Move them",
      cancelLabel: "Keep them where they are",
    });
    assert.match(html, /<h2 id="[^"]+-title" class="title">Move them to the other group for good\?<\/h2>/);
    const facts = [...html.matchAll(/<dt class="factLabel">([^<]+)<\/dt><dd class="factValue">([^<]+)<\/dd>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(facts, [
      ["Changes", "From next week they are due at the other group."],
      ["Stays", "Their sessions so far and their work."],
      ["Emails", "3 people: Ada, Ben and Cy."],
    ]);
    const buttons = [...html.matchAll(/<button[^>]*>(?:<span>)?([^<]+)/g)].map((m) => m[1]);
    assert.deepEqual(buttons, ["Keep them where they are", "Move them and email 3 people"]);
  });

  test("nobody emailed says so, and the button says only what it does", () => {
    const { html } = ask({ title: "Save the note?", confirmLabel: "Save the note", emails: { count: 0 } });
    assert.match(html, /<dt class="factLabel">Emails<\/dt><dd class="factValue">Nobody is emailed\.<\/dd>/);
    assert.match(html, />Save the note<\/span><\/button>/);
    assert.doesNotMatch(html, /and email/);
  });

  test("one person named is emailed by name, on the button and in the fact", () => {
    const { html } = ask({ title: "Give the session to Ada?", confirmLabel: "Give it to Ada", emails: { count: 1, name: "Ada" } });
    assert.match(html, />Give it to Ada and email Ada</);
    assert.match(html, /<dd class="factValue">Ada\.<\/dd>/);
  });

  test("Cancel is the default quiet button, and a press that can't be taken back is the danger button", () => {
    const { html } = ask({ title: "Delete it?", confirmLabel: "Delete it", danger: true });
    assert.match(html, /<button class="btn secondary md button" type="button" data-quiet=""><span>Cancel<\/span><\/button>/);
    assert.match(html, /<button class="btn danger md button" type="button"><span>Delete it<\/span><\/button>/);
  });

  test("with nothing to offer only the quiet button is drawn; while it waits for what it needs, the main button waits and the quiet one does not", () => {
    const nothing = ask({ title: "Send it?", confirmLabel: null, cancelLabel: "Keep writing", problem: "It could not be counted." }).html;
    assert.deepEqual([...nothing.matchAll(/<button[^>]*>(?:<span>)?([^<]+)/g)].map((m) => m[1]), ["Keep writing"]);
    const waiting = ask({ title: "Send it?", confirmLabel: "Send it", ready: false }).html;
    assert.match(waiting, /<button class="btn secondary md button" type="button" data-quiet=""><span>Cancel/, "the quiet button waits too");
    assert.match(waiting, /<button class="btn primary md button" type="button" disabled=""><span>Send it/);
  });

  test("a reason box: labelled, described, and a required one holds the main button until something is written", () => {
    const { html } = ask({
      title: "Take them off?",
      confirmLabel: "Take them off",
      reason: { label: "Why", hint: "Only the team reads this.", required: true, maxLength: 300 },
    });
    assert.match(html, /<label for="([^"]+)-reason" class="reasonLabel">Why<\/label><p id="\1-reason-hint" class="reasonHint">Only the team reads this\.<\/p>/);
    assert.match(html, /<textarea[^>]*maxLength="300"[^>]*required=""[^>]*aria-describedby="[^"]+-reason-hint"/i);
    assert.match(html, /<button class="btn primary md button" type="button" disabled="">/, "the main button is pressable with nothing written");
    const open = ask({ title: "Take them off?", confirmLabel: "Take them off", reason: { label: "Why" } }).html;
    assert.match(open, /<button class="btn primary md button" type="button"><span>Take them off<\/span>/, "an optional reason holds the button");
  });

  test("pressing the main button closes the dialog first, then acts; Cancel only closes", () => {
    let acted = 0;
    const { tree } = ask({ title: "Send it?", confirmLabel: "Send it", onConfirm: () => (acted += 1) });
    const [cancel, act] = [...elementsIn(tree())].filter((el) => typeof el.props.variant === "string");
    const before = globalThis[KIT].dismissed;
    cancel.props.onClick();
    assert.equal(globalThis[KIT].dismissed, before + 1);
    assert.equal(acted, 0, "Cancel acted");
    act.props.onClick();
    assert.equal(globalThis[KIT].dismissed, before + 2, "the press did not close the dialog through Modal");
    assert.equal(acted, 1);
  });

  test("a second press acts no more: the main button stops answering the moment it is pressed", () => {
    let acted = 0;
    const { tree } = ask({ title: "Send it?", confirmLabel: "Send it", closeOnConfirm: false, onConfirm: () => (acted += 1) });
    const act = [...elementsIn(tree())].filter((el) => typeof el.props.variant === "string")[1];
    act.props.onClick();
    act.props.onClick();
    act.props.onClick();
    assert.equal(acted, 1, "three presses acted more than once");
  });

  test("a caller that keeps it open while the work lands: busy words, both buttons waiting, and the problem said", () => {
    let acted = 0;
    const { html, tree } = ask({
      title: "Send it?",
      confirmLabel: "Send it",
      closeOnConfirm: false,
      busy: true,
      busyLabel: "Sending…",
      problem: "It was not sent. Try again in a moment.",
      onConfirm: () => (acted += 1),
    });
    assert.match(html, /<p class="problem" role="alert">It was not sent\. Try again in a moment\.<\/p>/);
    assert.equal((html.match(/disabled=""/g) ?? []).length, 2);
    assert.match(html, /Sending…/);
    const act = [...elementsIn(tree())].filter((el) => typeof el.props.variant === "string")[1];
    const before = globalThis[KIT].dismissed;
    act.props.onClick();
    assert.equal(globalThis[KIT].dismissed, before, "it closed although the caller asked to keep it open");
    assert.equal(acted, 1);
  });

  test("while busy, Escape, the dimmed page and Back do not close it; the caller's own close does", () => {
    let closed = 0;
    let handed = null;
    const { modal, tree } = ask({
      title: "Send it?",
      confirmLabel: "Send it",
      closeOnConfirm: false,
      busy: true,
      onClose: () => (closed += 1),
      onConfirm: (_reason, close) => (handed = close),
    });
    // Modal calls its onClose for Escape, the scrim and Back.
    modal.onClose();
    assert.equal(closed, 0, "a dismissal closed the dialog while its work was on its way");
    // The press hands the caller a close; while still busy, that close goes through.
    const fresh = ask({
      title: "Send it?",
      confirmLabel: "Send it",
      closeOnConfirm: false,
      onClose: () => (closed += 1),
      onConfirm: (_reason, close) => (handed = close),
    });
    [...elementsIn(fresh.tree())].filter((el) => typeof el.props.variant === "string")[1].props.onClick();
    assert.equal(typeof handed, "function");
    const before = globalThis[KIT].dismissed;
    handed();
    handed();
    assert.equal(globalThis[KIT].dismissed, before + 1, "close went through history more than once, or not at all");
    void tree;
  });

  test("focus, Escape and Back are Modal's, which holds them", () => {
    const modal = read("components", "ui", "Modal.tsx");
    assert.match(modal, /previouslyFocused\.current = document\.activeElement/, "Modal no longer remembers what opened it");
    assert.match(modal, /previouslyFocused\.current\.focus\(\)/, "Modal no longer hands focus back on close");
    assert.match(modal, /e\.key === "Escape"/);
    assert.match(modal, /useHistoryDismiss\(open, onClose\)/, "Back no longer closes a dialog");
    assert.match(modal, /aria-modal="true"/);
    const source = read("components", "ui", "ConfirmDialog.tsx");
    assert.match(source, /import Modal from "\.\/Modal";/);
    assert.doesNotMatch(source, /window\.confirm|createPortal/);
  });

  test("on a phone the buttons stack in drawn order, the one that acts first; a long label wraps rather than running off", () => {
    const css = cssOf("components", "ui", "ConfirmDialog.module.css");
    assert.match(css, /@media \(max-width: 36rem\) \{[^@]*\.actions \{\s*flex-direction: column;/);
    assert.doesNotMatch(css, /column-reverse|row-reverse|[\s;{]order:/, "the order on screen and the Tab order part company");
    assert.match(css, /\.actions \.button \{[^}]*white-space: normal;/);
    const source = read("components", "ui", "ConfirmDialog.tsx");
    assert.doesNotMatch(source, /size="sm"/, "a button under the 44px floor");
    // Drawn as they stand: the one that acts first below 36rem, the quiet one first wider.
    // CHANGED ON PURPOSE: when they stack is the kit's own hook, so a dialog that draws its own two buttons
    // stacks them by the same width; the width itself is unchanged.
    assert.match(read("components", "ui", "useStackedButtons.ts"), /const STACKED = maxWidth\("sm"\);/);
    assert.match(source, /const stacked = useStackedButtons\(\);/);
    assert.match(source, /\{stacked \? \[main, quiet\] : \[quiet, main\]\}/);
  });

  test("first focus goes to the reason box, else to the quiet button, after Modal has remembered what opened it", () => {
    const source = read("components", "ui", "ConfirmDialog.tsx");
    assert.match(source, /panel\.querySelector<HTMLElement>\("textarea, \[data-quiet\]"\)\?\.focus\(\);/);
  });
});

// ---------------------------------------------------------------------------
// 4. Choosing one of several
// ---------------------------------------------------------------------------

const GROUPS = [
  {
    heading: "First kind",
    choices: [
      { value: "one", label: "Answer one" },
      { value: "two", label: "Answer two" },
    ],
  },
  { heading: "Second kind", choices: [{ value: "three", label: "Answer three" }, { value: "four", label: "Not offered", disabled: true }] },
];

function bodyProps(over = {}) {
  return {
    id: "c1",
    inSheet: false,
    title: "A person's line",
    groups: GROUPS,
    value: "two",
    note: { label: "Note", hint: "Optional.", maxLength: 200 },
    written: "  a few words  ",
    onWrite: () => {},
    foot: "Choosing an answer saves it.",
    onClose: () => {},
    onChoose: () => {},
    ...over,
  };
}

describe("choosing one of several", () => {
  test("the menu: the note first, then each heading over its answers, the chosen one ticked and current, then the foot", () => {
    const html = draw(choice.ChoiceBody, bodyProps());
    assert.match(html, /<label for="c1-note" class="noteLabel">Note<\/label><p id="c1-note-hint" class="noteHint">Optional\.<\/p><input [^>]*id="c1-note"[^>]*maxLength="200"[^>]*aria-describedby="c1-note-hint"/i);
    assert.ok(html.indexOf("c1-note") < html.indexOf("data-choice"), "the note is not above the answers");
    assert.deepEqual(
      [...html.matchAll(/<p id="(c1-group-\d)" class="heading">([^<]+)<\/p>/g)].map((m) => m[2]),
      ["First kind", "Second kind"],
    );
    assert.match(html, /<div role="group" aria-labelledby="c1-group-0" class="group">/);
    const answers = [...html.matchAll(/<button type="button" data-choice="" class="([^"]+)"([^>]*)><span class="choiceLabel">([^<]+)<\/span>/g)];
    assert.deepEqual(answers.map((m) => m[3]), ["Answer one", "Answer two", "Answer three", "Not offered"]);
    assert.equal(answers[1][1], "choice chosen");
    assert.match(answers[1][2], /aria-current="true"/);
    assert.match(html, /Answer two<\/span><svg class="tick"/, "the chosen answer is marked by colour alone");
    assert.match(answers[3][2], /disabled=""/);
    assert.match(html, /<p class="foot">Choosing an answer saves it\.<\/p><\/div>$/);
    assert.doesNotMatch(html, /class="title"|Close/, "the laptop menu has no title bar of its own");
  });

  test("the sheet: the same answers in the same order, under a title with a Close button", () => {
    const menu = draw(choice.ChoiceBody, bodyProps());
    const sheet = draw(choice.ChoiceBody, bodyProps({ inSheet: true }));
    const order = (html) => [...html.matchAll(/class="choiceLabel">([^<]+)</g)].map((m) => m[1]);
    assert.deepEqual(order(sheet), order(menu));
    assert.match(sheet, /^<div class="body inSheet"><span class="grabber" aria-hidden="true"><\/span><div class="head"><h2 id="c1-title" class="title">A person&#x27;s line<\/h2><button type="button" class="close" aria-label="Close">/);
  });

  test("choosing hands over the answer, and the close follows; a disabled answer cannot be chosen", () => {
    const chosen = [];
    let closed = 0;
    const tree = choice.ChoiceBody(bodyProps({ onChoose: (value) => chosen.push(value), onClose: () => (closed += 1) }));
    const buttons = [...elementsIn(tree)].filter((el) => el.type === "button" && "data-choice" in el.props);
    assert.equal(buttons.length, 4);
    buttons[2].props.onClick();
    assert.deepEqual(chosen, ["three"]);
    assert.equal(buttons[3].props.disabled, true);
    const close = [...elementsIn(choice.ChoiceBody(bodyProps({ inSheet: true, onClose: () => (closed += 1) })))].find(
      (el) => el.type === "button" && el.props["aria-label"] === "Close",
    );
    close.props.onClick();
    assert.equal(closed, 1);
  });

  test("the sheet hands the note over with the answer, trimmed, and closes straight after: there is no Save", () => {
    const source = read("components", "ui", "ChoiceSheet.tsx").replace(/\s+/g, " ");
    // Both shapes: the answer and the trimmed note are handed over, then it closes.
    const handovers = source.match(/onChoose=\{\(chosen\) => \{ onChoose\(chosen, written\.trim\(\)\); (dismiss\(\); anchorRef\.current\?\.focus\(\);|closeMenu\(\);) \}\}/g) ?? [];
    assert.equal(handovers.length, 2, "the sheet and the menu do not both hand the answer over and close");
    assert.match(source, /<Modal open=\{open && isSheet\} onClose=\{onClose\} ariaLabel=\{title\} width="sm" sheet>/);
    const code = stripSource(read("components", "ui", "ChoiceSheet.tsx"), { keepStrings: true });
    assert.doesNotMatch(code, /\bSave\b/, "the sheet draws a Save button");
  });

  /**
   * The laptop menu, open, as its key and blur handlers see it: a note box
   * and answers that take focus (each `focus()` moves the page's focus to
   * it), the menu that holds them and the control that opened it. Its keys
   * are sent and where focus lands is read.
   *
   * WHAT THIS PROVES: which key does what, where focus is sent, when the menu
   * closes, and that the component hands its real key presses and blurs to
   * these functions. WHAT IT DOES NOT: there is no browser here, so the
   * browser's own Tab between two answers, the `relatedTarget` a real blur
   * carries, the portal's placement under its control and the first focus
   * on opening are not exercised; they need a browser spec.
   */
  function openMenu(names, disabled = []) {
    const page = { focused: null };
    const element = (name) => ({ name, focus() { page.focused = this; } });
    const control = element("the control");
    const box = element("note");
    const answers = names.map(element);
    const live = answers.filter((answer) => !disabled.includes(answer.name));
    const inside = new Set([box, ...answers]);
    const menu = {
      querySelectorAll(selector) {
        if (selector === choice.MENU_TABBABLE) return [box, ...live];
        if (selector === choice.MENU_ANSWERS) return live;
        throw new Error(`a selector the menu does not answer: ${selector}`);
      },
      contains: (node) => node === menu || inside.has(node),
    };
    const anchor = { contains: (node) => node === control };
    let closed = 0;
    const leave = () => {
      closed += 1;
      control.focus();
    };
    const send = (key, shiftKey = false, inSheet = false) => {
      const press = {
        key,
        shiftKey,
        prevented: false,
        stopped: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; },
      };
      const handled = choice.menuKey(press, menu, page.focused, leave, inSheet);
      return { handled, press };
    };
    return { page, control, box, answers, menu, anchor, send, closed: () => closed };
  }

  test("the laptop menu: Up and Down move between answers and go round, Home and End go to the ends, from the note box Down goes to the first", () => {
    const m = openMenu(["one", "two", "three"]);
    m.box.focus();
    assert.equal(m.send("ArrowUp").handled, false, "Up in the note box is the box's own");
    m.send("ArrowDown");
    assert.equal(m.page.focused.name, "one");
    m.send("ArrowDown");
    m.send("ArrowDown");
    assert.equal(m.page.focused.name, "three");
    assert.equal(m.send("ArrowDown").press.prevented, true);
    assert.equal(m.page.focused.name, "one", "Down from the last does not go round to the first");
    m.send("ArrowUp");
    assert.equal(m.page.focused.name, "three");
    m.send("Home");
    assert.equal(m.page.focused.name, "one");
    m.send("End");
    assert.equal(m.page.focused.name, "three");
    assert.equal(m.closed(), 0);
  });

  test("the laptop menu: an answer that cannot be chosen is stepped over", () => {
    const m = openMenu(["one", "two", "three"], ["two"]);
    m.answers[0].focus();
    m.send("ArrowDown");
    assert.equal(m.page.focused.name, "three");
  });

  test("the laptop menu: Tab past the last answer, or Shift+Tab before the note box, closes it and hands focus back to its control", () => {
    const m = openMenu(["one", "two"]);
    m.answers[0].focus();
    assert.equal(m.send("Tab").handled, false, "Tab in the middle is the browser's");
    m.answers[1].focus();
    const off = m.send("Tab");
    assert.equal(off.press.prevented, true, "Tab off the end walked on to the end of the page");
    assert.equal(m.closed(), 1);
    assert.equal(m.page.focused, m.control);
    const back = openMenu(["one"]);
    back.box.focus();
    back.send("Tab", true);
    assert.equal(back.closed(), 1);
    assert.equal(back.page.focused, back.control);
  });

  test("the laptop menu: Escape closes it and hands focus back; in the sheet Escape and Tab are Modal's", () => {
    const m = openMenu(["one"]);
    m.answers[0].focus();
    const escape = m.send("Escape");
    assert.equal(escape.press.prevented && escape.press.stopped, true);
    assert.equal(m.page.focused, m.control);
    const sheet = openMenu(["one", "two"]);
    sheet.answers[1].focus();
    assert.equal(sheet.send("Escape", false, true).handled, false);
    assert.equal(sheet.send("Tab", false, true).handled, false);
    sheet.send("ArrowDown", false, true);
    assert.equal(sheet.page.focused.name, "one", "the sheet's Up and Down are the menu's");
  });

  test("the laptop menu closes when focus or a press goes elsewhere on the page, not when it goes back to its own control or nowhere", () => {
    const m = openMenu(["one"]);
    assert.equal(choice.leavesMenu({ elsewhere: true }, m.menu, m.anchor), true);
    assert.equal(choice.leavesMenu(m.answers[0], m.menu, m.anchor), false);
    assert.equal(choice.leavesMenu(m.control, m.menu, m.anchor), false, "a press on its own control closes it twice and opens it again");
    assert.equal(choice.leavesMenu(null, m.menu, m.anchor), false, "the window losing focus closed the menu");
  });

  test("the laptop menu is wired to those handlers, and a press outside uses the same rule", () => {
    const source = read("components", "ui", "ChoiceSheet.tsx").replace(/\s+/g, " ");
    assert.match(source, /onKeyDown=\{\(event\) => menuKey\(event, event\.currentTarget, document\.activeElement, closeMenu\)\}/);
    assert.match(source, /if \(leavesMenu\(event\.relatedTarget, event\.currentTarget, anchorRef\.current\)\) onClose\(\);/);
    assert.match(source, /const outside = \(target: EventTarget \| null\) => leavesMenu\(target, menuRef\.current, anchorRef\.current\);/);
    assert.match(source, /onKeyDown=\{inSheet \? \(event\) => void menuKey\(event, event\.currentTarget, document\.activeElement, onClose, true\) : undefined\}/);
  });

  test("every answer, and Close, is 44px or taller at every width", () => {
    const css = cssOf("components", "ui", "ChoiceSheet.module.css");
    assert.match(ruleOf(css, ".choice"), /min-height: 2\.75rem;/);
    assert.match(css, /\.inSheet \.choice \{[^}]*min-height: 3rem;/);
    const close = ruleOf(css, ".close");
    assert.match(close, /width: 2\.75rem;/);
    assert.match(close, /height: 2\.75rem;/);
  });

  test("a line under an answer and a line under the title are drawn only when handed, in both shapes", () => {
    for (const inSheet of [false, true]) {
      // Handed neither: every answer is drawn as it always was, its label alone, and there is no line under the title.
      const plain = renderToStaticMarkup(choice.ChoiceBody(bodyProps({ inSheet })));
      assert.doesNotMatch(plain, /class="lead"|withDetail|choiceDetail|choiceWords/);
      assert.match(plain, /<button type="button" data-choice="" class="choice"><span class="choiceLabel">Answer one<\/span><\/button>/);
      assert.match(plain, /<button type="button" data-choice="" class="choice chosen" aria-current="true"><span class="choiceLabel">Answer two<\/span>/);
      // Handed both: the line under the title comes before the note, and the answer with a line is a whole row.
      const groups = [{ choices: [{ value: "one", label: "Answer one", detail: "A line about answer one." }, { value: "two", label: "Answer two" }] }];
      const lined = renderToStaticMarkup(choice.ChoiceBody(bodyProps({ inSheet, groups, lead: "A line under the title." })));
      assert.match(lined, /<p class="lead">A line under the title\.<\/p>/);
      assert.ok(lined.indexOf('class="lead"') < lined.indexOf('class="note"'), "the line under the title is not above the note");
      assert.match(lined, /class="choice withDetail"><span class="choiceWords"><span class="choiceLabel">Answer one<\/span><span class="choiceDetail">A line about answer one\.<\/span><\/span>/);
      assert.match(lined, /class="choice chosen" aria-current="true"><span class="choiceLabel">Answer two<\/span>/, "an answer with no line keeps its shape beside one that has one");
    }
    // The sheet hands the line under the title to both shapes.
    assert.match(read("components", "ui", "ChoiceSheet.tsx").replace(/\s+/g, " "), /const shared = \{[^}]*\blead\b[^}]*\};/);
  });

  test("it is not a second Dropdown: Dropdown stays the combobox for a value in a form", () => {
    const source = read("components", "ui", "ChoiceSheet.tsx");
    assert.match(source, /Why not `Dropdown`/);
    assert.doesNotMatch(source, /role="combobox"|role="listbox"/);
  });
});

// ---------------------------------------------------------------------------
// 5. The empty state
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The search box (ADDED, December 2026)
// ---------------------------------------------------------------------------

describe("the search box", () => {
  test("the kit's field drawn as a search, named for a screen reader, the magnifier hidden, the name its placeholder unless one is given", async () => {
    const { SearchInput } = await loadTs("components/ui/Input.tsx");
    const html = draw(SearchInput, { label: "Find a person", className: "where", maxLength: 200 });
    assert.match(html, /^<label class="searchBox where"><span class="srOnly">Find a person<\/span><svg[^>]*aria-hidden="true"[^>]*class="searchIcon"/);
    const field = /<input [^>]*\/>/.exec(html)[0];
    for (const part of ['type="search"', 'placeholder="Find a person"', 'class="control search"']) assert.ok(field.includes(part), `${part} in ${field}`);
    assert.match(field, /max[lL]ength="200"/, "the field's own props reach it");
    assert.equal(textOf(html), "Find a person");
    // A placeholder of the caller's own wins; nothing a caller hands in makes it anything but a search.
    const own = draw(SearchInput, { label: "Search", placeholder: "Names only", type: "text" });
    assert.ok(own.includes('placeholder="Names only"') && own.includes('type="search"'), own);
    assert.match(own, /^<label class="searchBox">/);
  });

  test("its field keeps the kit field's 44px floor and ring; the magnifier sits inside it and takes no press", () => {
    const css = cssOf("components", "ui", "Input.module.css");
    assert.match(ruleOf(css, ".control"), /min-height: 2\.75rem;/);
    assert.match(ruleOf(css, ".search"), /padding-left: 2\.5rem;/);
    assert.match(ruleOf(css, ".searchBox"), /position: relative;/);
    assert.match(ruleOf(css, ".searchIcon"), /pointer-events: none;/);
    assert.match(ruleOf(css, ".searchIcon"), /position: absolute;/);
  });

  test("the field drawn for every other caller is as it was", async () => {
    const { Input, Textarea, Select } = await loadTs("components/ui/Input.tsx");
    assert.equal(draw(Input, { id: "x" }), '<input id="x" class="control "/>');
    assert.equal(draw(Input, { id: "x", className: "wide" }), '<input id="x" class="control wide"/>');
    assert.equal(draw(Textarea, { id: "y" }), '<textarea id="y" class="control textarea "></textarea>');
    assert.equal(draw(Select, { id: "z" }), '<select id="z" class="control select "></select>');
  });

  test("an intake's Offers draws the kit's controls: the search box, the filters and Show more, and none of its own", () => {
    const source = stripSource(read("features", "applications", "intakeReview", "OffersScreen.tsx"), { keepStrings: true });
    assert.match(source, /import \{ SearchInput \} from "@\/components\/ui\/Input";/);
    assert.match(source, /import Button from "@\/components\/ui\/Button";/);
    assert.match(source, /import Select from "@\/components\/ui\/Select";/);
    assert.match(source, /<SearchInput\b/);
    assert.match(source, /<Button type="button" variant="ghost"/);
    assert.doesNotMatch(source, /<input\b|<button\b|<select\b/);
    // Each name is a 44px target on a phone.
    const css = cssOf("features", "applications", "intakeReview", "offers.module.css");
    assert.match(css.slice(css.lastIndexOf("@media")), /\.name \{\s*min-height: 44px;/);
  });
});

describe("the empty state", () => {
  test("a sentence, an optional second line and an optional action, in that order", () => {
    const action = createElement("button", { type: "button" }, "Read last week's reports");
    assert.equal(
      draw(EmptyState, { title: "No reports for this week yet", body: "Each report appears here after its session.", action }),
      '<div class="root"><p class="title">No reports for this week yet</p><p class="body">Each report appears here after its session.</p><div class="action"><button type="button">Read last week&#x27;s reports</button></div></div>',
    );
    assert.equal(draw(EmptyState, { title: "Nothing here yet" }), '<div class="root"><p class="title">Nothing here yet</p></div>');
  });

  test("the in-card size is the same block with less room round it", () => {
    assert.equal(draw(EmptyState, { title: "Nobody matches", size: "card" }), '<div class="root card"><p class="title">Nobody matches</p></div>');
    const css = cssOf("components", "ui", "EmptyState.module.css");
    assert.match(ruleOf(css, ".card"), /padding: var\(--space-8\) var\(--space-6\);/);
    assert.match(css, /@media \(max-width: 48rem\)[^@]*\.card \{/);
  });

  test("the line size is one quiet paragraph, the sentence and its second line run on, with no room round it", () => {
    assert.equal(
      draw(EmptyState, { title: "Nothing needs you.", body: "Requests to decide show here.", size: "line" }),
      '<div class="root line"><p class="lineText">Nothing needs you. Requests to decide show here.</p></div>',
    );
    assert.equal(draw(EmptyState, { title: "Nothing here yet.", size: "line" }), '<div class="root line"><p class="lineText">Nothing here yet.</p></div>');
    const css = cssOf("components", "ui", "EmptyState.module.css");
    const line = ruleOf(css, ".root.line");
    for (const declaration of ["display: block;", "margin: 0;", "padding: 0;", "text-align: start;"]) assert.ok(line.includes(declaration), declaration);
    assert.match(ruleOf(css, ".lineText"), /color: var\(--color-text-muted\);/);
    // The phone block gives `.root` room of its own; the line's two classes outrank it.
    assert.match(css, /@media \(max-width: 48rem\)[^@]*\.root \{/);
  });

  test("the rule for what it says is written on the component", () => {
    assert.match(read("components", "ui", "EmptyState.tsx"), /offers a next step only if this\s+\* person can take it/);
  });
});

// ---------------------------------------------------------------------------
// 6. Saving and loading
// ---------------------------------------------------------------------------

describe("saving", () => {
  // A summer instant: 09:05 UTC is 10:05am in London.
  const SUMMER = new Date("2027-07-01T09:05:00Z");
  // A winter one: 18:00 UTC is 6pm in London.
  const WINTER = new Date("2027-01-12T18:00:00Z");

  test("'Saved' and the time, read in London whatever the machine's own zone", () => {
    assert.equal(saved.savedWords(SUMMER), "Saved 10:05am");
    assert.equal(saved.savedWords(WINTER.getTime()), "Saved 6pm");
    assert.equal(saved.savedWords(), "Saved");
    assert.equal(saved.savedWords(new Date("nonsense")), "Saved");
  });

  test("a save with a time stays beside what was saved; without one it is a flash the browser starts", () => {
    assert.match(draw(saved.default, { state: "saved", at: SUMMER }), /<span class="saved"><span class="check" aria-hidden="true">✓<\/span>Saved 10:05am<\/span>/);
    assert.doesNotMatch(draw(saved.default, { state: "saved" }), /Saved/, "the flash is the browser's to start, after the page is live");
    assert.match(draw(saved.default, { state: "saving" }), /<span class="saving">Saving…<\/span>/);
  });

  test("a failed save names no cause unless the caller knows it; the cause and Try again are the caller's to ask for", () => {
    const quiet = draw(saved.default, { state: "error" });
    assert.equal(quiet, '<span class="root" role="status" aria-live="polite"><span class="error">Not saved.</span></span>');
    assert.doesNotMatch(quiet, /connection|Try again/);
    assert.match(draw(saved.default, { state: "error", errorWords: saved.NOT_SAVED_CONNECTION_WORDS }), /<span class="error">Not saved\. Check your connection\.<\/span>/);
    assert.match(draw(saved.default, { state: "error", errorWords: "The week has closed." }), /<span class="error">The week has closed\.<\/span>/);
    const retry = draw(saved.default, { state: "error", onRetry: () => {} });
    assert.match(retry, /<button class="btn secondary sm retry" type="button"><span>Try again<\/span><\/button>/);
    assert.match(retry, /^<span class="root" role="status" aria-live="polite">/);
  });

  test("every screen that used this line before it took errorWords reads as it did, and no new screen borrows its sentence", () => {
    // The sentence, byte for byte, as the component said it before it took `errorWords`.
    assert.equal(saved.LAST_CHANGE_NOT_STORED, "Couldn't save \u2014 your last change isn't stored.");
    assert.equal(
      draw(saved.default, { state: "error", errorWords: saved.LAST_CHANGE_NOT_STORED }),
      '<span class="root" role="status" aria-live="polite"><span class="error">Couldn&#x27;t save \u2014 your last change isn&#x27;t stored.</span></span>',
    );
    // Those screens: each use, by file, with how many it draws. Held both ways.
    const EARLIER_SCREENS = {
      "app/(app)/worksheets/(author)/[worksheetId]/page.tsx": 1,
      "features/admin/MemberItem.tsx": 2,
      "features/courses/ExerciseSubmit.tsx": 1,
      "features/courses/WeekView.tsx": 1,
      "features/courses/weekBlocks/SourceCard.tsx": 1,
      "features/worksheets/circulation/CopyEditor.tsx": 1,
      "features/worksheets/circulation/ReviewPanel.tsx": 1,
      "features/worksheets/circulation/SettingsPanel.tsx": 1,
      "features/worksheets/respond/RespondPage.tsx": 1,
    };
    const found = {};
    for (const file of sourceFiles(".tsx")) {
      const code = readFileSync(join(SRC, file), "utf8");
      const uses = code.match(/<SavedFlash\b[^>]*\/>/g) ?? [];
      const earlier = uses.filter((use) => use.includes("errorWords={LAST_CHANGE_NOT_STORED}")).length;
      if (earlier > 0) found[file] = earlier;
      if (file in EARLIER_SCREENS) {
        assert.equal(earlier, uses.length, `${file}: a SavedFlash there no longer reads as it did`);
      }
    }
    assert.deepEqual(found, EARLIER_SCREENS, "the screens drawing the earlier sentence moved: take a moved screen out of this list, and give a new screen NOT_SAVED_WORDS or its own words");
  });

  test("its words keep the house rules, and its colours are the light text values", () => {
    const source = read("components", "ui", "SavedFlash.tsx");
    for (const [name, value] of Object.entries({ SAVING_WORDS: saved.SAVING_WORDS, NOT_SAVED_WORDS: saved.NOT_SAVED_WORDS, NOT_SAVED_CONNECTION_WORDS: saved.NOT_SAVED_CONNECTION_WORDS, TRY_AGAIN_WORDS: saved.TRY_AGAIN_WORDS })) {
      assert.doesNotMatch(value, /[\u2013\u2014]/, `${name} has a dash in it`);
      assert.ok(source.includes(name));
    }
    const css = cssOf("components", "ui", "SavedFlash.module.css");
    assert.match(ruleOf(css, ".saved"), /color: var\(--color-ok\);/);
    assert.match(ruleOf(css, ".error"), /color: var\(--color-danger-text\);/);
    assert.match(css, /@media \(max-width: 48rem\)[^@]*\.root \.retry \{\s*min-height: 2\.75rem;/, "Try again is under 44px on a phone");
  });
});

describe("loading", () => {
  test("a list's shape: one live region naming what loads, and the rows it stands in for", () => {
    const html = draw(SkeletonRows, { rows: 3, ariaLabel: "Loading accounts" });
    assert.match(html, /^<div class="rows" role="status"><span class="label">Loading accounts<\/span>/);
    assert.equal((html.match(/class="row" aria-hidden="true"/g) ?? []).length, 3);
    assert.equal((html.match(/class="bar dot"/g) ?? []).length, 3);
    assert.equal((draw(SkeletonRows, { rows: 2, avatar: false }).match(/class="bar dot"/g) ?? []).length, 0);
    assert.equal((draw(SkeletonRows, { rows: 0 }).match(/class="row"/g) ?? []).length, 1, "nought rows still stands something in");
  });
});

// ---------------------------------------------------------------------------
// 7. On a phone
// ---------------------------------------------------------------------------

describe("on a phone", () => {
  const NEW_SHEETS = ["ChoiceSheet.module.css", "ConfirmDialog.module.css", "EmailedLine.module.css"];

  test("every new stylesheet ends with its phone block", () => {
    for (const sheet of NEW_SHEETS) {
      const css = cssOf("components", "ui", sheet);
      const last = css.lastIndexOf("@media");
      assert.ok(last >= 0, `${sheet} has no @media block`);
      assert.match(css.slice(last), /^@media \(max-width: (36|48|60|80)rem\)/, `${sheet} does not end with a max-width block at one of the site's breakpoints`);
    }
  });

  test("the controls the kit draws here are the 44px Button, or say their own 44px", () => {
    for (const file of ["ConfirmDialog.tsx", "ChoiceSheet.tsx"]) {
      assert.doesNotMatch(read("components", "ui", file), /size="sm"/, `${file} draws a small button`);
    }
    assert.match(read("components", "ui", "Button.module.css"), /\.md \{ min-height: 2\.75rem;/);
  });
});

// ---------------------------------------------------------------------------
// 8. The places moved onto the kit
// ---------------------------------------------------------------------------

describe("the places moved onto the kit stay on it", () => {
  test("the events update asks in the site's dialog, with the route's own count, and never in the browser's box", () => {
    const source = read("features", "events", "AttendeeDashboard.tsx");
    const flat = source.replace(/\s+/g, " ");
    assert.doesNotMatch(source, /window\.confirm\(\s*`Send this update/);
    assert.match(source, /<ConfirmDialog\b/);
    assert.doesNotMatch(source, /EmailedLine/, "a line under the form says a count the browser tallied");
    // The count is asked of the route when the dialog opens, with the same tick the send uses.
    assert.match(flat, /askBroadcastCount\(event\.id, broadcastIncludeWaitlist\)/);
    assert.match(flat, /value: emailsFact\(counted\)/);
    assert.match(flat, /`Send the update to \$\{peopleWords\(counted\)\}`/);
    assert.doesNotMatch(flat, /emailsFact\(recipientCount\)|peopleWords\(recipientCount\)/, "the dialog says the browser's tally");
    // Nothing is offered without the route's count, or when it is nobody.
    assert.match(flat, /: counted !== null && counted > 0 \? `Send the update to \$\{peopleWords\(counted\)\}` : null \}/);
    assert.match(flat, /ready=\{asking\.kind !== "counting"\}/);
    // It stays open while it sends, says a failure, and closes (handing focus back) only once sent.
    assert.match(flat, /closeOnConfirm=\{false\} busy=\{broadcastState\.kind === "sending"\}/);
    assert.match(flat, /void sendBroadcast\(\)\.then\(\(sent\) => \{ if \(sent\) close\(\); \}\);/);
    // The same two conditions before it asks, and the same send.
    assert.match(flat, /if \(!broadcastSubject\.trim\(\) \|\| !broadcastBody\.trim\(\)\)/);
    assert.match(flat, /if \(recipientCount === 0\) \{ setBroadcastState\(\{ kind: "error", message: "Nobody has a confirmed place or is on the waiting list, so there is nobody to email\.", \}\); return; \}/);
    assert.match(flat, /body: JSON\.stringify\(\{ subject: broadcastSubject, body: broadcastBody, includeWaitlisted: broadcastIncludeWaitlist, \}\)/);
    assert.equal((flat.match(/(?<!function )sendBroadcast\(\)/g) ?? []).length, 1, "the update can be sent from somewhere other than the dialog's main button");
  });

  test("the route's count: asked for with the preview, the tick passed on, a refusal in the route's words, anything else said plainly", async (t) => {
    const calls = [];
    const real = globalThis.fetch;
    t.after(() => {
      globalThis.fetch = real;
    });
    // The page's fetch, stood in for: each call answers as a route would.
    const answering = (status, body) => {
      globalThis.fetch = async (url, init) => {
        calls.push({ url, init: JSON.parse(init.body), method: init.method });
        return { ok: status >= 200 && status < 300, status, json: async () => body };
      };
    };
    answering(200, { ok: true, people: 10 });
    assert.deepEqual(await broadcast.askBroadcastCount("ev 1", false), { kind: "count", people: 10 });
    assert.deepEqual(calls[0], { url: "/api/events/ev%201/broadcast", init: { preview: true, includeWaitlisted: false }, method: "POST" });
    answering(200, { ok: true, people: 0 });
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "count", people: 0 });
    assert.equal(calls[1].init.includeWaitlisted, true);
    answering(200, { ok: true, people: -1 });
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "failed" });
    answering(200, { ok: true });
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "failed" });
    answering(400, { error: "Too many to email at once." });
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "refused", words: "Too many to email at once." });
    answering(403, { error: "Forbidden." });
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "failed" }, "a refusal not worded for people reached the dialog");
    answering(500, null);
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "failed" });
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    assert.deepEqual(await broadcast.askBroadcastCount("e", true), { kind: "failed" });
    globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    assert.deepEqual(await broadcast.askBroadcastCount("e", true, 5), { kind: "failed" }, "a count that never comes holds the dialog for ever");
    assert.doesNotMatch(broadcast.COUNT_FAILED_WORDS, /[\u2013\u2014]/);
  });

  test("the rule that a count is the server's is written where a caller reads it", () => {
    assert.match(read("lib", "words", "emails.ts"), /THE COUNT MUST COME FROM THE SERVER THAT WILL SEND/);
    assert.match(read("components", "ui", "EmailedLine.tsx"), /never a tally of what the browser holds/);
  });

  test("the mailing list's channel state is the kit's pill, not a pill of its own", () => {
    assert.match(read("features", "admin", "SubscriptionsTable.tsx"), /<Chip\b[^>]*tone=\{stateTone\}/);
    assert.doesNotMatch(cssOf("features", "admin", "SubscriptionsTable.module.css"), /\.statePill(Subscribed|Pending|Unsubscribed)? \{/);
  });

  test("the membership list's empty line is the kit's empty state", () => {
    const source = read("features", "admin", "MembershipTable.tsx");
    assert.match(source, /<EmptyState\s+size="card"\s+title="No accounts match that\."/);
    // Its action clears what hid the accounts, and is offered only when something did.
    assert.match(source, /query !== "" \|\| show !== "all" \|\| !includeUnapproved \? \(/);
    assert.doesNotMatch(source, /<p className=\{styles\.muted\}>No accounts match that\.<\/p>/);
  });
});

describe("a menu that hangs from a control closes only when a scroll moves that control", () => {
  const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  const boxHolding = (...held) => ({ contains: (node) => held.includes(node) });

  test("the page or the window scrolling moves everything; a box moves only what it holds", async () => {
    const { scrollMovesAnchor } = await loadTs("components/ui/scrollMovesAnchor.ts");
    const control = { nodeType: 1 };
    const other = { nodeType: 1 };
    assert.equal(scrollMovesAnchor({ contains: () => true }, control), true, "the document holds every control");
    assert.equal(scrollMovesAnchor({}, control), true, "the window has no box of its own");
    assert.equal(scrollMovesAnchor(null, control), true, "a scroll with no target closes, as before");
    assert.equal(scrollMovesAnchor(boxHolding(control), control), true, "a box holding the control moves it");
    assert.equal(scrollMovesAnchor(boxHolding(other), control), false, "a box beside the control leaves it where it was");
    assert.equal(scrollMovesAnchor(boxHolding(), control), false, "the menu's own list does not hold the control");
    assert.equal(scrollMovesAnchor(boxHolding(other), null), true, "with no control to ask about, close");
  });

  test("each of the three menus asks that question of a scroll, and none closes on every scroll", () => {
    for (const [file, anchor] of [
      ["components/ui/Dropdown.tsx", "triggerRef.current"],
      ["components/ui/JoinMenu.tsx", "triggerRef.current"],
      ["components/ui/ChoiceSheet.tsx", "anchorRef.current"],
    ]) {
      const source = stripSource(readFileSync(join(SRC, file), "utf8"), { keepStrings: true });
      const listeners = [...source.matchAll(/addEventListener\(\s*"scroll"\s*,\s*(\w+)\s*,\s*true\s*\)/g)].map((m) => m[1]);
      assert.deepEqual(listeners, ["onScroll"], `${file} listens for scroll once, through onScroll`);
      assert.ok(
        source.includes(`scrollMovesAnchor(e.target, ${anchor})`) || source.includes(`scrollMovesAnchor(event.target, ${anchor})`),
        `${file} asks whether the scroll moved its own control`,
      );
    }
  });
});

describe("choosing one of several: the lines under the note, and the one press at the foot", () => {
  test("lines under the note box are drawn under it and read with it, after its hint", () => {
    const html = draw(choice.ChoiceBody, bodyProps({ note: { label: "Note", hint: "Optional.", maxLength: 200, after: createElement("p", null, "Who reads it.") } }));
    assert.match(html, /<input [^>]*aria-describedby="c1-note-hint c1-note-after"/i);
    assert.match(html, /<div id="c1-note-after" class="noteAfter"><p>Who reads it\.<\/p><\/div>/);
    assert.ok(html.indexOf("c1-note-after\" class") < html.indexOf("data-choice"), "under the box, above the answers");
  });

  test("the press at the foot: drawn once, after the answers, and pressing it calls back", () => {
    const pressed = [];
    const props = bodyProps({ action: { label: "Clear it", onPress: () => pressed.push("pressed") } });
    const html = draw(choice.ChoiceBody, props);
    const at = html.indexOf('data-action=""');
    assert.ok(at > html.lastIndexOf("data-choice"), "after every answer");
    assert.equal(html.indexOf('data-action=""'), html.lastIndexOf('data-action=""'));
    assert.match(html, /<button type="button" data-action="" class="actionButton">Clear it<\/button>/);
    const button = [...elementsIn(choice.ChoiceBody(props))].find((el) => el.type === "button" && "data-action" in el.props);
    button.props.onClick();
    assert.deepEqual(pressed, ["pressed"]);
  });

  test("in both shapes the press closes as an answer does, and Tab reaches it in the menu", () => {
    const source = read("components", "ui", "ChoiceSheet.tsx").replace(/\s+/g, " ");
    assert.match(source, /onPress: \(\) => \{ action\.onPress\(\); dismiss\(\); anchorRef\.current\?\.focus\(\); \}/, "the sheet closes and hands focus back");
    assert.match(source, /onPress: \(\) => \{ action\.onPress\(\); closeMenu\(\); \}/, "the menu closes");
    assert.ok(choice.MENU_TABBABLE.split(", ").includes("button[data-action]"));
    assert.ok(!choice.MENU_ANSWERS.includes("data-action"), "the press is never one of the answers the arrows move between");
  });

  test("without either, a sheet is drawn exactly as before: no lines under the box, no press", () => {
    const html = draw(choice.ChoiceBody, bodyProps());
    assert.doesNotMatch(html, /noteAfter|data-action|c1-note-after/);
    assert.match(html, /aria-describedby="c1-note-hint"/);
    assert.match(html, /<p class="foot">Choosing an answer saves it\.<\/p><\/div>$/, "the foot is still the last thing drawn");
  });
});
