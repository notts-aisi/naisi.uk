/**
 * EVERY FIELD OF A KIND WITH A FORM IS ACCOUNTED FOR.
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class this guards
 *
 * A field of a block that nobody can change. The week editor draws each kind
 * of block from a file of its own (`src/features/courses/weekEditor/kinds/`),
 * and once its panel has a form (`HAS_FORM` in `panels/<kind>.tsx`, read
 * through `kindHasForm` in `kindList.ts`) that kind is changed on the page
 * and in the panel alone. A field the model gives the kind and neither place
 * sets is then a field nobody can change: no error, nothing different on
 * screen, and the week's author finds out only when a participant reads the
 * old words. So each formed kind's file says, field by field, where it is set
 * (`export const FIELDS: KindFields<TheBlock>`: "page", "panel", "worked
 * out" or "not settable yet", each with why), and this guard holds that
 * declaration to the model's type, read with the compiler's parser from
 * `src/lib/courses/weekBlocks/model.ts`:
 *
 *  - every field of the type (but `id` and `type`) is declared, and nothing
 *    is declared that the type no longer has;
 *  - the type named is the kind's own (its `type` is the kind the file draws);
 *  - each place is one of the four, and each why is written;
 *  - every file in `kinds/` draws a kind `kindList.ts` names, or is one of the
 *    files that draw no kind (`NOT_A_KIND`, each with why, held both ways);
 *  - a kind has `FIELDS` exactly when its panel has a form: one formed later
 *    sets its panel's `HAS_FORM` and exports its `FIELDS` in the same change,
 *    and nothing here is edited;
 *  - This week's panel, once it has a form, sets the sections' Due: the
 *    section's `FIELDS` says its Due is set in the panel.
 *
 * And what the forms DRAW, not only what the list claims: each formed kind is
 * drawn on the page (its kind's file) and in the panel (its panel's file),
 * from a made-up block of its kind, with React's hooks drawn by hand and
 * nothing of the editor stood in but the words-with-marks slot (its editor
 * brings a React of its own, which cannot run under hooks drawn by hand: it
 * is one typeable line, as the page suite's seams have it) and the drag file
 * of the kit's list of things inside a block (`EditorListDrag.tsx`, a
 * package with React of its own too: it draws the rows it wraps), and
 * every control a person can use there (outside anything inert, not read
 * only, not off) is used: a field typed into, every other choice of a menu,
 * every choice not chosen, a switch or a tick box pressed. What each use
 * hands the store is compared with the block it was drawn from, and what the
 * forms that appear then (a notebook's own field) are used in turn. A field
 * the list says is set on the page or in the panel must be changed by
 * something drawn there; a field it says is worked out or not settable yet
 * must be changed by nothing; every control has a name (its `aria-label`, the
 * label whose `htmlFor` is its id, the label it sits inside, or its choice
 * group's name and its own words). A control that takes a value and that
 * this guard has no way to use (a native radio, a range, a box with no
 * handler) is REPORTED, never skipped: a field set by it would otherwise pass
 * unseen as set by nothing. A press that is not a choice (a button such as
 * "Add a box" or "Move up") is not used here: what it does to a block is held
 * by its kind's own suite, and the fields it brings into view are used once
 * a choice has drawn them. A field changed by what the page draws round a
 * kind, not by the kind itself, is listed in `DRAWN_ELSEWHERE` with why, held
 * both ways.
 *
 * The compiler holds `FIELDS` to its type too (`KindFields` makes every key
 * required); this guard runs with the unit tests and says which field, in
 * words, and also catches what the compiler cannot (a kind formed with no
 * `FIELDS` at all, the wrong kind's type, an empty why).
 *
 * A model type the parser cannot follow (anything but object types,
 * intersections of them and names of other types in the model) is reported,
 * never skipped.
 *
 * ## Its own self-test
 *
 * `RED_CASES` puts each way round the guard back, in memory, over the real
 * sources, and holds that the guard finds it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const MODEL_PATH = "src/lib/courses/weekBlocks/model.ts";
const EDITOR = "src/features/courses/weekEditor";
const KINDS_DIR = `${EDITOR}/kinds`;
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const PLACES = new Set(["page", "panel", "worked out", "not settable yet"]);

/** The files in `kinds/` that draw no kind of their own, each with why. Held both ways. */
const NOT_A_KIND = {
  "types.tsx": "what every kind's file is handed (KindContext, KindProps) and the fields' own type (KindFields): no kind",
  "participant.ts": "the participant with nothing done that the kinds still drawn by the member's card are drawn for: lines and stand-ins",
  "other.tsx": "draws every kind with no file of its own, read only, with its panel's one line saying where it is changed: no form, no fields",
};

const parse = (name, source) => ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const nameOf = (node) => (node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : null);

/**
 * The keys of a type in the model, by name: its object types' members,
 * through intersections and names of other types in the model; and the
 * literal its `type` key holds. `unresolved` says what could not be followed.
 */
function modelTypeOf(model, name) {
  const aliases = new Map();
  for (const statement of model.statements) if (ts.isTypeAliasDeclaration(statement)) aliases.set(statement.name.text, statement.type);
  const keys = new Set();
  const unresolved = [];
  let literal = null;
  const visit = (node, seen) => {
    if (ts.isParenthesizedTypeNode(node)) return visit(node.type, seen);
    if (ts.isIntersectionTypeNode(node)) return node.types.forEach((each) => visit(each, seen));
    if (ts.isTypeLiteralNode(node)) {
      for (const member of node.members) {
        const key = nameOf(member.name);
        if (!ts.isPropertySignature(member) || key === null) {
          unresolved.push(`a member of ${name} that is not a named field`);
          continue;
        }
        keys.add(key);
        if (key === "type" && member.type && ts.isLiteralTypeNode(member.type) && ts.isStringLiteral(member.type.literal)) literal = member.type.literal.text;
      }
      return;
    }
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && !node.typeArguments && aliases.has(node.typeName.text)) {
      const next = node.typeName.text;
      if (seen.has(next)) return;
      return visit(aliases.get(next), new Set([...seen, next]));
    }
    unresolved.push(`${name}: ${node.getText()}`);
  };
  if (!aliases.has(name)) return { keys, literal, unresolved: [`${name} is not a type in the model`] };
  visit(aliases.get(name), new Set([name]));
  return { keys, literal, unresolved };
}

/** The kinds `kindList.ts` draws from a file of their own: each file's name in `kinds/`, by the block type it draws. */
function kindFilesOf(kindList) {
  const fileOfName = new Map();
  for (const statement of kindList.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause?.name) continue;
    const from = statement.moduleSpecifier.text;
    if (from.startsWith("./kinds/")) fileOfName.set(statement.importClause.name.text, from.slice("./kinds/".length));
  }
  const out = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && nameOf(node.name) === "EDITOR_KINDS" && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      for (const property of node.initializer.properties) {
        if (!ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer)) continue;
        const kind = property.initializer.properties.find((each) => ts.isPropertyAssignment(each) && nameOf(each.name) === "Kind");
        const file = kind && ts.isIdentifier(kind.initializer) ? fileOfName.get(kind.initializer.text) : undefined;
        if (file) out.set(file, nameOf(property.name));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(kindList);
  return out;
}

/** A kind's file's `FIELDS`, read: the type it names and each key's place and why; null for a file with none. */
function fieldsOf(kindFile) {
  let found = null;
  for (const statement of kindFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    for (const declaration of statement.declarationList.declarations) {
      if (nameOf(declaration.name) !== "FIELDS") continue;
      const problems = [];
      if (!exported) problems.push("FIELDS is not exported");
      const annotation = declaration.type;
      let typeName = null;
      if (annotation && ts.isTypeReferenceNode(annotation) && nameOf(annotation.typeName) === "KindFields" && annotation.typeArguments?.length === 1) {
        const argument = annotation.typeArguments[0];
        typeName = ts.isTypeReferenceNode(argument) ? nameOf(argument.typeName) : null;
      }
      if (typeName === null) problems.push("FIELDS is not declared as KindFields<one of the model's block types>");
      const entries = new Map();
      if (!declaration.initializer || !ts.isObjectLiteralExpression(declaration.initializer)) problems.push("FIELDS is not written out as an object, key by key");
      else {
        for (const property of declaration.initializer.properties) {
          const key = ts.isPropertyAssignment(property) ? nameOf(property.name) : null;
          if (key === null || !ts.isObjectLiteralExpression(property.initializer)) {
            problems.push(`a key of FIELDS that cannot be read: ${property.getText().slice(0, 60)}`);
            continue;
          }
          const value = (name) => {
            const found = property.initializer.properties.find((each) => ts.isPropertyAssignment(each) && nameOf(each.name) === name);
            return found && (ts.isStringLiteral(found.initializer) || ts.isNoSubstitutionTemplateLiteral(found.initializer)) ? found.initializer.text : null;
          };
          entries.set(key, { place: value("place"), why: value("why") });
        }
      }
      found = { typeName, entries, problems };
    }
  }
  return found;
}

/**
 * Every way a kind's fields are not accounted for, in words. `kinds` is each
 * file in `kinds/` by its name, with its source; `formed(type)` is
 * `kindHasForm`; `thisWeekFormed` is This week's panel's `HAS_FORM`.
 */
export function fieldProblems({ model, kindList, kinds, formed, thisWeekFormed, notAKind = NOT_A_KIND }) {
  const problems = [];
  const modelFile = parse("model.ts", model);
  const byFile = kindFilesOf(parse("kindList.ts", kindList));
  const fileFor = (base) => [`${base}.tsx`, `${base}.ts`].find((name) => kinds.has(name)) ?? null;
  const typeOfFile = new Map();
  for (const [base, type] of byFile) {
    const file = fileFor(base);
    if (file === null) problems.push(`kindList.ts draws ${type} from kinds/${base}, which is not a file`);
    else typeOfFile.set(file, type);
  }
  for (const name of Object.keys(notAKind)) {
    if (!kinds.has(name)) problems.push(`NOT_A_KIND lists kinds/${name}, which is not a file: take it off the list`);
    if (typeOfFile.has(name)) problems.push(`NOT_A_KIND lists kinds/${name}, which kindList.ts draws ${typeOfFile.get(name)} from`);
  }
  const sectionFields = { formed: false, fields: null };
  for (const [name, source] of kinds) {
    if (name in notAKind) continue;
    const type = typeOfFile.get(name);
    if (!type) {
      problems.push(`kinds/${name} draws no kind kindList.ts names, and is not listed in NOT_A_KIND with why`);
      continue;
    }
    const fields = fieldsOf(parse(name, source));
    const hasForm = formed(type);
    if (type === "part") Object.assign(sectionFields, { formed: hasForm, fields });
    if (hasForm && fields === null) {
      problems.push(`kinds/${name}: its panel has a form, so the file exports FIELDS: KindFields<…> saying where each of its fields is set`);
      continue;
    }
    if (!hasForm && fields !== null) {
      problems.push(`kinds/${name} exports FIELDS, but its panel has no form: set HAS_FORM in its panel in the same change, or take FIELDS out`);
      continue;
    }
    if (fields === null) continue;
    for (const problem of fields.problems) problems.push(`kinds/${name}: ${problem}`);
    if (fields.typeName === null) continue;
    const shape = modelTypeOf(modelFile, fields.typeName);
    for (const what of shape.unresolved) problems.push(`kinds/${name}: the model's type could not be followed: ${what}`);
    if (shape.literal !== type) problems.push(`kinds/${name} draws ${type}, but its FIELDS are declared against ${fields.typeName}, whose type is ${shape.literal ?? "not one kind"}`);
    const own = [...shape.keys].filter((key) => key !== "id" && key !== "type");
    for (const key of own) if (!fields.entries.has(key)) problems.push(`kinds/${name}: ${fields.typeName}.${key} is a field nobody can change: say where it is set in FIELDS`);
    for (const [key, { place, why }] of fields.entries) {
      if (!shape.keys.has(key) || key === "id" || key === "type") problems.push(`kinds/${name}: FIELDS declares ${key}, which ${fields.typeName} does not have`);
      if (!PLACES.has(place)) problems.push(`kinds/${name}: FIELDS.${key} is set in ${JSON.stringify(place)}, not one of ${[...PLACES].join(", ")}`);
      if (typeof why !== "string" || why.trim().length < 20) problems.push(`kinds/${name}: FIELDS.${key} needs a written why`);
    }
  }
  if (thisWeekFormed && !(sectionFields.formed && sectionFields.fields?.entries.get("due")?.place === "panel")) {
    problems.push("This week's panel has a form, which sets each section's Due: the section's FIELDS says its due is set in the panel");
  }
  return problems;
}

// ---------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------

const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const loader = createLoader({
  stubs: new Map([
    ["next/link", "export default function Link() { return null; }"],
    ["next/navigation", "export function useRouter() { return {}; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('no browser database here'); }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const { kindHasForm } = await loader.loadTs(join("features", "courses", "weekEditor", "kindList.ts"));
const { HAS_FORM: THIS_WEEK_FORMED } = await loader.loadTs(join("features", "courses", "weekEditor", "panels", "thisWeek.tsx"));

const REAL = {
  model: read(MODEL_PATH),
  kindList: read(`${EDITOR}/kindList.ts`),
  kinds: new Map(
    readdirSync(join(ROOT, KINDS_DIR))
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => [name, read(`${KINDS_DIR}/${name}`)]),
  ),
  formed: kindHasForm,
  thisWeekFormed: THIS_WEEK_FORMED,
};

describe("every field of a kind with a form is accounted for", () => {
  test("the tree as it is: no field of a formed kind is left unset, and every file in kinds/ is accounted for", () => {
    assert.deepEqual(fieldProblems(REAL), []);
  });

  test("the guard reads the model and the kinds' declarations as they are: a formed kind's fields are its type's", () => {
    const model = parse("model.ts", REAL.model);
    const source = modelTypeOf(model, "SourceBlock");
    assert.deepEqual(source.unresolved, []);
    assert.equal(source.literal, "source");
    assert.deepEqual([...source.keys].sort(), ["by", "compute", "date", "id", "kind", "lead", "minutes", "note", "time", "title", "type", "url"]);
    const formed = [...REAL.kinds].filter(([name]) => !(name in NOT_A_KIND) && fieldsOf(parse(name, REAL.kinds.get(name))) !== null).map(([name]) => name);
    assert.ok(formed.length >= 3, `the formed kinds: ${formed.join(", ")}`);
    for (const name of formed) assert.ok(kindHasForm(kindFilesOf(parse("kindList.ts", REAL.kindList)).get(name.replace(/\.tsx?$/, ""))), name);
  });

  test("the files that draw no kind are each listed with why, and each is a file", () => {
    for (const [name, why] of Object.entries(NOT_A_KIND)) {
      assert.ok(REAL.kinds.has(name), name);
      assert.ok(why.length > 30, name);
    }
  });
});

// ---------------------------------------------------------------------------
// What the forms draw
// ---------------------------------------------------------------------------

/** A formed kind's field changed by what the page draws round the kind, not by the kind's own drawing: each with why. Held both ways. */
const DRAWN_ELSEWHERE = {
  "part.blocks":
    "a section's blocks are drawn by the page under its title (renderSectionBlocks): the places to add a block, each block's menu and each block's own form",
};

const HAND = "__weekEditorKindFieldsHand";
// Nothing of the editor stood in but the words-with-marks slot and the list's drag: what is drawn is what a person meets. The slot's
// editor brings a React of its own that cannot run under these hand-drawn hooks, so it is one typeable line, named
// by its label, that hands its caller the words typed as one line or one paragraph, as the real slot hands them.
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    [
      "../ProseSlot",
      `export default function ProseSlot(p) { return globalThis[${JSON.stringify(`${HAND}React`)}].createElement('textarea', { 'aria-label': p.label, value: JSON.stringify(p.value), readOnly: p.readOnly, onChange: (e) => p.onChange(p.line ? [{ text: e.target.value }] : [{ type: 'p', runs: [{ text: e.target.value }] }]) }); }`,
    ],
    // The kit's list of things inside a block drags through a package with React of its own, which cannot run under
    // these hand-drawn hooks: its drag file draws the rows it wraps, and nothing starts a drag. Every control a
    // person uses in the list (its presses) is the list's own, drawn as it is.
    [
      "./EditorListDrag",
      "export default function EditorListDrag(p) { return p.children; }\nexport function useListRow() { return { setNodeRef() {}, handleRef() {}, handleProps: {}, style: undefined, dragging: false }; }",
    ],
    ["next/link", "export default function Link() { return null; }"],
    ["next/navigation", "export function useRouter() { return {}; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('no browser database here'); }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const handKinds = await hand.loadTs(join("features", "courses", "weekEditor", "kindList.ts"));
const { WEEK_BLOCK_LIMITS } = await hand.loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const NONE = { ticks: 0, answers: 0, sent: 0 };
const SAMPLE_WEEK = sectionedWeekBlocks();
const allOf = (blocks) => blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]);

/** The first made-up block of each kind in the sample week: what each formed kind is drawn from. */
const SAMPLES = new Map();
for (const block of allOf(SAMPLE_WEEK)) if (!SAMPLES.has(block.type)) SAMPLES.set(block.type, block);
// A formed kind the sectioned week holds none of (the outcomes, In the session, Go further) is drawn from the first
// of its kind in the made-up week with everything in it. Only formed kinds: one with no form still has no sample.
for (const block of allOf(syntheticWeekBlocks())) if (!SAMPLES.has(block.type) && handKinds.EDITOR_KINDS[block.type]?.hasForm) SAMPLES.set(block.type, block);

const within = (node) => {
  const out = [];
  const walk = (each) => {
    if (typeof each === "string") return;
    out.push(each);
    for (const child of each.children ?? []) walk(child);
  };
  walk(node);
  return out;
};
const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" ").trim());

/** The kinds of input a person types words or a number into (no type is text). */
const TYPED_INPUTS = new Set([undefined, "text", "url", "email", "number", "search", "tel", "password"]);

/** The roles that make an element a control that takes a value, as assistive technology reads it. */
const VALUE_ROLES = new Set(["checkbox", "switch", "radio", "slider", "spinbutton", "combobox", "textbox", "searchbox", "listbox", "option", "menuitemcheckbox", "menuitemradio"]);

/**
 * Every control a person can use in a drawing, in order: a description, and
 * how to use it (each use a separate try); and every control that takes a
 * value which this has no way to use, with what it is (`use` null), for the
 * caller to report.
 */
function controlsIn(elements) {
  const shut = new Set();
  for (const el of elements) if (el.props?.inert) for (const inside of within(el)) shut.add(inside);
  const groups = elements.filter((el) => el.props?.role === "radiogroup");
  const labels = elements.filter((el) => el.type === "label");
  const nameOf = (el) => {
    if (el.props["aria-label"]) return el.props["aria-label"];
    const label = el.props.id ? labels.find((each) => each.props.htmlFor === el.props.id) : null;
    if (label) return wordsIn(label);
    // A label round the control names it (the kit's Switch draws its box inside its own label).
    const around = labels.find((each) => each !== el && within(each).includes(el));
    if (around && wordsIn(around)) return wordsIn(around);
    if (el.props.role === "radio") {
      const group = groups.find((each) => within(each).includes(el));
      if (group?.props["aria-label"]) return `${group.props["aria-label"]}: ${wordsIn(el)}`;
    }
    return null;
  };
  const out = [];
  elements.forEach((el, at) => {
    if (shut.has(el) || el.props?.disabled || typeof el.type !== "string") return;
    const props = el.props ?? {};
    const box = el.type === "input" && (props.type === "checkbox" || props.type === "radio");
    const takesValue =
      (el.type === "input" && props.type !== "hidden") || el.type === "textarea" || el.type === "select" || VALUE_ROLES.has(props.role) || Boolean(props.contentEditable);
    if (!takesValue) return;
    // A field a person cannot type into is no control (a tick box or a radio ignores read only, so they do not).
    if (!box && props.readOnly && el.type !== "select") return;
    let handled = false;
    const field = (el.type === "input" && TYPED_INPUTS.has(props.type)) || el.type === "textarea";
    if (field && typeof props.onChange === "function") {
      handled = true;
      out.push({ at, name: nameOf(el), use: (now) => now.props.onChange({ target: { value: "12" }, currentTarget: { value: "12" } }) });
    }
    if (el.type === "select" && typeof props.onChange === "function") {
      handled = true;
      for (const option of within(el).filter((each) => each.type === "option" && each.props.value !== props.value)) {
        const value = option.props.value;
        out.push({ at, name: nameOf(el), use: (now) => now.props.onChange({ target: { value }, currentTarget: { value } }) });
      }
    }
    if (el.type === "input" && props.type === "checkbox" && typeof props.onChange === "function") {
      handled = true;
      // Pressed: the box turned the other way, as the browser hands it to the handler.
      out.push({ at, name: nameOf(el), use: (now) => now.props.onChange({ target: { checked: !now.props.checked }, currentTarget: { checked: !now.props.checked } }) });
    }
    if (props.role === "radio" && typeof props.onClick === "function") {
      handled = true;
      if (props["aria-checked"] !== true) out.push({ at, name: nameOf(el), use: (now) => now.props.onClick({ stopPropagation() {}, preventDefault() {} }) });
    }
    if (!handled) {
      const what = el.type === "input" ? `an input of type ${props.type ?? "text"}` : props.role ? `a ${el.type} with role ${props.role}` : `a ${el.type}`;
      out.push({ at, name: nameOf(el), use: null, what });
    }
  });
  return out;
}

/** A kind drawn on the page or in the panel, from `block`, with every change handed to the store recorded. */
function drawingOf(place, { Kind, Panel }, block, blocks, record) {
  const week = blocks.map((each) => (each.id === block.id ? block : each.type === "part" ? { ...each, blocks: each.blocks.map((child) => (child.id === block.id ? block : child)) } : each));
  const setBlock = (id, next) => record.push(next);
  const common = { blocks: week, stored: blocks, setBlock, replaceBlocks() {}, select() {}, readOnly: false, countsOf: () => NONE, readings: {}, chooseReading() {}, limits: WEEK_BLOCK_LIMITS };
  if (place === "panel") return h(Panel, { ...common, block, counts: NONE, sectionNumber: 1, ids: { runId: "a-run", weekId: "w01", weekNumber: 1 } });
  const ctx = {
    ...common,
    runId: "a-run",
    weekId: "w01",
    weekNumber: 1,
    selected: null,
    publicIds: new Set(),
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: WEEK_BLOCK_LIMITS.partTitle,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };
  return h(Kind, { block, ctx, sectionNumber: 1, inSection: false });
}

const keysChanged = (before, after) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));

/**
 * What can be changed where, for one formed kind: every key each control
 * drawn on the page and in the panel changes, used from the sample block and
 * then from each block those uses make (so a form that appears after a choice
 * is used too), and every control with no name.
 */
async function reachedBy(kind, sample, blocks) {
  const reached = { page: new Map(), panel: new Map() };
  const unnamed = [];
  const unusable = [];
  const seen = new Set([JSON.stringify(sample)]);
  let frontier = [sample];
  for (let depth = 0; depth < 2 && frontier.length > 0; depth += 1) {
    const next = [];
    for (const block of frontier) {
      for (const place of ["page", "panel"]) {
        const first = makeHandRenderer(HAND);
        await first.mount(drawingOf(place, kind, block, blocks, []));
        const controls = controlsIn(first.elements());
        for (const control of controls) {
          if (control.name === null && !unnamed.includes(`${place}: a control`)) unnamed.push(`${place}: a control`);
          if (control.use === null) {
            const said = `${place}: “${control.name ?? "a control with no name"}” (${control.what})`;
            if (!unusable.includes(said)) unusable.push(said);
            continue;
          }
          const record = [];
          const fresh = makeHandRenderer(HAND);
          await fresh.mount(drawingOf(place, kind, block, blocks, record));
          await control.use(fresh.elements()[control.at]);
          await fresh.settle();
          for (const changed of record) {
            for (const key of keysChanged(block, changed)) if (!reached[place].has(key)) reached[place].set(key, control.name ?? "a control with no name");
            const mark = JSON.stringify(changed);
            if (!seen.has(mark) && seen.size < 60) {
              seen.add(mark);
              next.push(changed);
            }
          }
        }
      }
    }
    frontier = next;
  }
  return { reached, unnamed, unusable };
}

/**
 * Every way what a formed kind's forms draw differs from what its `FIELDS`
 * says, in words. `kinds` is each formed kind's type with its two drawings
 * and its `FIELDS` as the module exports them.
 */
export async function drawnProblems(kinds, { samples = SAMPLES, elsewhere = DRAWN_ELSEWHERE, blocks = SAMPLE_WEEK } = {}) {
  const problems = [];
  for (const [type, { Kind, Panel, fields }] of kinds) {
    const sample = samples.get(type);
    if (!sample) {
      problems.push(`${type}: no made-up block of this kind to draw it from: add one to the sample week`);
      continue;
    }
    const { reached, unnamed, unusable } = await reachedBy({ Kind, Panel }, sample, blocks);
    for (const where of unnamed) problems.push(`${type}, ${where} with no name (no label, no aria-label, no named choice)`);
    for (const where of unusable) problems.push(`${type}, ${where} is a control this guard cannot use: teach controlsIn to use it, never leave it unused`);
    for (const [key, { place }] of Object.entries(fields ?? {})) {
      const named = `${type}.${key}`;
      if (place === "page" || place === "panel") {
        if (place === "page" && named in elsewhere) continue;
        if (!reached[place].has(key)) problems.push(`${named}: FIELDS says it is set ${place === "page" ? "on the page" : "in the panel"}, and nothing drawn there changes it`);
      } else {
        for (const where of ["page", "panel"]) {
          if (reached[where].has(key)) problems.push(`${named}: FIELDS says it is ${place}, and “${reached[where].get(key)}” ${where === "page" ? "on the page" : "in the panel"} changes it`);
        }
      }
    }
  }
  for (const named of Object.keys(elsewhere)) {
    const [type, key] = named.split(".");
    const kind = kinds.get(type);
    if (kind && kind.fields?.[key]?.place !== "page") problems.push(`DRAWN_ELSEWHERE lists ${named}, which its FIELDS does not say is set on the page: take it off the list`);
  }
  return problems;
}

/** Each formed kind, its two drawings and its FIELDS, as the modules export them. */
async function formedKinds() {
  const out = new Map();
  for (const [type, entry] of Object.entries(handKinds.EDITOR_KINDS)) {
    if (!entry.hasForm) continue;
    const file = kindFilesOf(parse("kindList.ts", REAL.kindList));
    const base = [...file].find(([, each]) => each === type)?.[0];
    const loaded = await hand.loadTs(join("features", "courses", "weekEditor", "kinds", `${base}.tsx`));
    out.set(type, { Kind: entry.Kind, Panel: entry.Panel, fields: loaded.FIELDS });
  }
  return out;
}

describe("what each formed kind's forms draw is what its FIELDS says", () => {
  test("the tree as it is: every field said to be set on the page or in the panel is changed by something drawn there, and nothing else is", async () => {
    const kinds = await formedKinds();
    assert.ok(kinds.size >= 3, [...kinds.keys()].join(", "));
    assert.deepEqual(await drawnProblems(kinds), []);
  });

  test("the check uses the forms as a person would: what each drawing changes, for the three kinds formed first", async () => {
    const kinds = await formedKinds();
    const seen = async (type) => {
      const { reached } = await reachedBy(kinds.get(type), SAMPLES.get(type), SAMPLE_WEEK);
      return { page: [...reached.page.keys()].sort(), panel: [...reached.panel.keys()].sort() };
    };
    assert.deepEqual(await seen("source"), { page: [], panel: ["by", "compute", "date", "kind", "lead", "minutes", "note", "title", "url"] }, "a notebook's own field is used once the menu has made it one");
    assert.deepEqual(await seen("reflection"), { page: ["prompts"], panel: ["minutes", "prompts"] });
    assert.deepEqual(await seen("part"), { page: ["framing", "title"], panel: ["due"] });
  });

  test("and for a task, a link box and a written answer: the switch for Google Drive or Docs is pressed, by its name", async () => {
    const kinds = await formedKinds();
    const seen = async (type) => {
      const { reached, unusable } = await reachedBy(kinds.get(type), SAMPLES.get(type), SAMPLE_WEEK);
      assert.deepEqual(unusable, [], type);
      return { page: [...reached.page.keys()].sort(), panel: [...reached.panel.keys()].sort(), switch: reached.panel.get("driveOnly") ?? null };
    };
    assert.deepEqual(await seen("task"), {
      page: ["title", "what"],
      panel: ["answerFewest", "answerWords", "closes", "driveOnly", "linkLabel", "minutes", "question"],
      switch: "Google Drive or Docs only",
    });
    assert.deepEqual(await seen("linkBox"), { page: ["hint", "label"], panel: ["driveOnly", "minutes"], switch: "Google Drive or Docs only" });
    assert.deepEqual(await seen("writtenAnswer"), { page: ["guidance", "prompt"], panel: ["boxes", "due", "minutes", "words"], switch: null });
  });

  test("and for the outcomes, In the session and Go further: words typed on the page; minutes, In the session's two switches and Go further's pieces in the panel", async () => {
    const kinds = await formedKinds();
    const seen = async (type) => {
      const { reached, unusable, unnamed } = await reachedBy(kinds.get(type), SAMPLES.get(type), SAMPLE_WEEK);
      assert.deepEqual([unusable, unnamed], [[], []], type);
      return { page: [...reached.page.keys()].sort(), panel: [...reached.panel.keys()].sort() };
    };
    assert.deepEqual(await seen("outcomes"), { page: ["heading", "items"], panel: [] }, "the lines are typed on the page; the panel's list only puts them in order");
    // Its sample's words say nothing of pairs: the pairs switch is pressed, which stores both, and the laptop switch it brings is pressed in turn.
    assert.deepEqual(await seen("inTheSession"), { page: ["beforeYouCome", "body"], panel: ["laptop", "minutes", "pairs"] });
    const session = await reachedBy(kinds.get("inTheSession"), SAMPLES.get("inTheSession"), SAMPLE_WEEK);
    assert.match(session.reached.panel.get("pairs"), /^People work in pairs this week\b/, "the switch is pressed by its name");
    assert.deepEqual(await seen("goFurther"), { page: ["heading", "intro"], panel: ["items"] }, "the open piece's settings change the pieces");
  });

  test("the fields listed as drawn elsewhere are each a formed kind's field said to be set on the page, each with why", () => {
    for (const [named, why] of Object.entries(DRAWN_ELSEWHERE)) {
      assert.match(named, /^[a-zA-Z]+\.[a-zA-Z]+$/);
      assert.ok(why.length > 30, named);
    }
  });
});

// ---------------------------------------------------------------------------
// Its own self-test
// ---------------------------------------------------------------------------

const withKind = (name, change) => ({ ...REAL, kinds: new Map([...REAL.kinds].map(([file, source]) => [file, file === name ? change(source) : source])) });
const swap = (from, to) => (source) => {
  assert.ok(source.includes(from), `the red case's text is in the source: ${from}`);
  return source.replace(from, to);
};

const RED_CASES = [
  [
    "a field of a formed kind left out of its FIELDS",
    () => withKind("reading.tsx", swap(/\n {2}minutes: \{[^\n]*\},/.exec(REAL.kinds.get("reading.tsx"))[0], "")),
    /SourceBlock\.minutes is a field nobody can change/,
  ],
  [
    "a field the model gains that no form sets",
    () => ({ ...REAL, model: swap("  prompts: ReflectionPrompt[];", "  prompts: ReflectionPrompt[];\n  heading: string;")(REAL.model) }),
    /ReflectionBlock\.heading is a field nobody can change/,
  ],
  [
    "a field declared that the model no longer has",
    () => ({ ...REAL, model: swap('  /** "2021", "August 2026", or "". */\n  date: string;', "")(REAL.model) }),
    /FIELDS declares date, which SourceBlock does not have/,
  ],
  [
    "a formed kind with no FIELDS",
    () => withKind("reflection.tsx", swap("export const FIELDS: KindFields<ReflectionBlock>", "const NOT_FIELDS: KindFields<ReflectionBlock>")),
    /kinds\/reflection\.tsx: its panel has a form, so the file exports FIELDS/,
  ],
  [
    "a FIELDS that is not exported",
    () => withKind("reflection.tsx", swap("export const FIELDS: KindFields<ReflectionBlock>", "const FIELDS: KindFields<ReflectionBlock>")),
    /FIELDS is not exported/,
  ],
  [
    "FIELDS on a kind whose panel has no form",
    () => ({ ...REAL, formed: (type) => type !== "reflection" && REAL.formed(type) }),
    /kinds\/reflection\.tsx exports FIELDS, but its panel has no form/,
  ],
  [
    "FIELDS declared against another kind's type",
    () => withKind("reflection.tsx", swap("KindFields<ReflectionBlock>", "KindFields<SourceBlock>")),
    /draws reflection, but its FIELDS are declared against SourceBlock, whose type is source/,
  ],
  [
    "a place that is not one of the four",
    () => withKind("reflection.tsx", swap('minutes: { place: "panel"', 'minutes: { place: "somewhere"')),
    /FIELDS\.minutes is set in "somewhere"/,
  ],
  [
    "a why left unwritten",
    () => withKind("reflection.tsx", swap(/minutes: \{ place: "panel", why: "[^"]*" \}/.exec(REAL.kinds.get("reflection.tsx"))[0], 'minutes: { place: "panel", why: "" }')),
    /FIELDS\.minutes needs a written why/,
  ],
  [
    "a new file in kinds/ that no list names",
    () => ({ ...REAL, kinds: new Map([...REAL.kinds, ["quiz.tsx", "export default function QuizKind() { return null; }"]]) }),
    /kinds\/quiz\.tsx draws no kind kindList\.ts names/,
  ],
  [
    "a file listed as no kind that is not there",
    () => ({ ...REAL, notAKind: { ...NOT_A_KIND, "gone.ts": "a file that was taken out long ago, still listed" } }),
    /NOT_A_KIND lists kinds\/gone\.ts, which is not a file/,
  ],
  [
    "This week formed while the section's Due is set nowhere",
    () => withKind("section.tsx", swap('due: { place: "panel"', 'due: { place: "not settable yet"')),
    /This week's panel has a form, which sets each section's Due/,
  ],
  [
    "a model type the parser cannot follow",
    () => ({ ...REAL, model: swap("export type ReflectionBlock = {", "export type ReflectionBlock = Omit<SourceBlock, \"kind\"> & {")(REAL.model) }),
    /the model's type could not be followed: ReflectionBlock: Omit<SourceBlock, "kind">/,
  ],
];

describe("its own self-test: each way round it, put back in memory, is found", () => {
  for (const [what, make, expected] of RED_CASES) {
    test(what, () => {
      const problems = fieldProblems(make());
      assert.ok(problems.some((problem) => expected.test(problem)), `${what}: ${JSON.stringify(problems)}`);
    });
  }
});

/** The kit's Switch, as the forms drawn here import it. */
const { default: HandSwitch } = await hand.loadTs(join("components", "ui", "Switch.tsx"));

/** What a component returns, with every element `drop` picks taken out (before anything under it is drawn). */
function withoutElements(node, drop) {
  if (Array.isArray(node)) return node.map((each) => withoutElements(each, drop));
  if (!node || typeof node !== "object" || !("type" in node)) return node;
  if (drop(node)) return null;
  if (node.props?.children === undefined) return node;
  return { ...node, props: { ...node.props, children: withoutElements(node.props.children, drop) } };
}

const DRAWN_RED_CASES = [
  [
    "a panel that claims a form and draws none",
    (kinds) => new Map([...kinds, ["reflection", { ...kinds.get("reflection"), Panel: () => null }]]),
    /reflection\.minutes: FIELDS says it is set in the panel, and nothing drawn there changes it/,
  ],
  [
    // A section's panel draws its minutes, added up from its blocks, and nothing there changes them.
    "a field said to be set in the panel that is only drawn there",
    (kinds) => new Map([...kinds, ["part", { ...kinds.get("part"), fields: { ...kinds.get("part").fields, time: { place: "panel", why: "said to be set in the panel" } } }]]),
    /part\.time: FIELDS says it is set in the panel, and nothing drawn there changes it/,
  ],
  [
    "a field said not settable yet that a form changes",
    (kinds) => new Map([...kinds, ["source", { ...kinds.get("source"), fields: { ...kinds.get("source").fields, title: { place: "not settable yet", why: "said not to be set yet" } } }]]),
    /source\.title: FIELDS says it is not settable yet, and “Title” in the panel changes it/,
  ],
  [
    "a field said to be typed on the page that only its panel changes",
    (kinds) => new Map([...kinds, ["reflection", { ...kinds.get("reflection"), fields: { ...kinds.get("reflection").fields, minutes: { place: "page", why: "said to be typed on the page" } } }]]),
    /reflection\.minutes: FIELDS says it is set on the page, and nothing drawn there changes it/,
  ],
  [
    "a control with no name",
    (kinds) => {
      const Panel = () => h("input", { value: "", onChange() {} });
      return new Map([...kinds, ["reflection", { ...kinds.get("reflection"), Panel }]]);
    },
    /reflection, panel: a control with no name/,
  ],
  [
    "a switch declared settable that is not drawn",
    (kinds) => {
      const { Panel } = kinds.get("linkBox");
      // The link box's own panel, drawn with every kit Switch taken out of what it returns.
      const NoSwitch = (props) => withoutElements(Panel(props), (node) => node.type === HandSwitch);
      return new Map([...kinds, ["linkBox", { ...kinds.get("linkBox"), Panel: NoSwitch }]]);
    },
    /linkBox\.driveOnly: FIELDS says it is set in the panel, and nothing drawn there changes it/,
  ],
  [
    "a switch that changes a field said not settable yet",
    (kinds) => new Map([...kinds, ["linkBox", { ...kinds.get("linkBox"), fields: { ...kinds.get("linkBox").fields, driveOnly: { place: "not settable yet", why: "said not to be set yet" } } }]]),
    /linkBox\.driveOnly: FIELDS says it is not settable yet, and “Google Drive or Docs only” in the panel changes it/,
  ],
  [
    "a control that takes a value which the guard cannot use",
    (kinds) => {
      const Panel = () => h("input", { type: "range", "aria-label": "How hard it is", value: 3, onChange() {} });
      return new Map([...kinds, ["reflection", { ...kinds.get("reflection"), Panel }]]);
    },
    /reflection, panel: “How hard it is” \(an input of type range\) is a control this guard cannot use/,
  ],
  [
    "a tick box with no handler",
    (kinds) => {
      const Panel = () => h("label", null, h("input", { type: "checkbox", checked: false, readOnly: true }), "Counted twice");
      return new Map([...kinds, ["reflection", { ...kinds.get("reflection"), Panel }]]);
    },
    /reflection, panel: “Counted twice” \(an input of type checkbox\) is a control this guard cannot use/,
  ],
  [
    "a formed kind with no made-up block to draw it from",
    (kinds) => new Map([...kinds, ["checklist", { Kind: () => null, Panel: () => null, fields: {} }]]),
    /checklist: no made-up block of this kind to draw it from/,
  ],
];

describe("its own self-test, for what the forms draw: each way round it, put back in memory, is found", () => {
  for (const [what, make, expected] of DRAWN_RED_CASES) {
    test(what, async () => {
      const problems = await drawnProblems(make(await formedKinds()));
      assert.ok(problems.some((problem) => expected.test(problem)), `${what}: ${JSON.stringify(problems)}`);
    });
  }
  test("a field drawn elsewhere that its FIELDS no longer says is on the page", async () => {
    const problems = await drawnProblems(await formedKinds(), { elsewhere: { ...DRAWN_ELSEWHERE, "source.title": "said to be drawn elsewhere" } });
    assert.ok(problems.some((problem) => /DRAWN_ELSEWHERE lists source\.title/.test(problem)), JSON.stringify(problems));
  });
});
