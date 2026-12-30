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
 * out" or "not in cut 1", each with why), and this guard holds that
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
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const MODEL_PATH = "src/lib/courses/weekBlocks/model.ts";
const EDITOR = "src/features/courses/weekEditor";
const KINDS_DIR = `${EDITOR}/kinds`;
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const PLACES = new Set(["page", "panel", "worked out", "not in cut 1"]);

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
    () => withKind("section.tsx", swap('due: { place: "panel"', 'due: { place: "not in cut 1"')),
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
