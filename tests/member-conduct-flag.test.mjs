/**
 * Flags on a person's record: the stored shape and what a write may change,
 * who reads a flag, and what every route answers to every kind of reader.
 *
 * ## What a flag is, and the rules this file holds
 *
 * A flag is a light note admins keep about a member: Prioritise,
 * Deprioritise or For the record, with what it is about, a reason, who set it
 * and when, who wrote its words, and a day to look again. Several to a
 * person, in `memberConductFlags/{uid}`, shut to every browser. This file
 * holds that:
 *
 *  - NOBODY BUT AN ADMIN IS SENT ANYTHING OF A FLAG, the person it is about
 *    included: not a reason, not a kind, not that one exists, not in an
 *    error. Every reader and every writer is asked by every kind of reader the
 *    other suites of this surface use, and the refusals are read key by key.
 *  - AN ADMIN IS NEVER SENT THEIR OWN: the record and the routes refuse it,
 *    and the Flags page leaves their row out.
 *  - EVERY READING IS AN OPENING, RECORDED FIRST. One person's record is a
 *    `conduct-flag` row written before the flag is read; the Flags page is one
 *    `conduct-flags-list` row naming everybody on it, written before it is
 *    answered. Either stays shut when its row cannot be written. A count with
 *    no names, and a write, is not an opening.
 *  - EVERY WRITE ANSWERS `{ ok, id }` AND NOTHING OF A FLAG.
 *  - New words name whoever wrote them beside whoever set the flag; removing
 *    a flag takes its words and leaves its openings; a flag set before there
 *    were several reads as one entry and moves into the list on the first
 *    write with nothing lost; twenty is the most.
 *
 * The handlers run in the stubbed world `tests/lib/handoverWorld.mjs`
 * provides (the session, the view-as guard and the Admin SDK are stubbed;
 * the routes and the libraries behind them are real). The last section walks
 * `src` for every file that names a flag and holds each to a written reason.
 *
 * Every person, reason and date here is made up for this file.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g;
const STUBS = new Map([["server-only", "export {};"]]);

function resolveLocalTs(specifier, fromFile) {
  const base = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : resolve(dirname(fromFile), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const graph = new Map();
let tsc = null;

function dataUrl(source) {
  return `data:text/javascript;base64,${Buffer.from(source, "utf8").toString("base64")}`;
}

function stubUrl(key) {
  const cached = graph.get(key);
  if (cached) return cached;
  const url = dataUrl(STUBS.get(key));
  graph.set(key, url);
  return url;
}

async function transpileToDataUrl(file) {
  if (STUBS.has(file)) return stubUrl(file);
  const cached = graph.get(file);
  if (cached) return cached;
  const { outputText } = tsc.transpileModule(readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: { target: tsc.ScriptTarget.ES2022, module: tsc.ModuleKind.ESNext },
  });
  const rewrites = new Map();
  for (const [, , , specifier] of outputText.matchAll(SPECIFIER)) {
    if (rewrites.has(specifier)) continue;
    if (STUBS.has(specifier)) {
      rewrites.set(specifier, stubUrl(specifier));
    } else if (specifier.startsWith(".") || specifier.startsWith("@/")) {
      const target = resolveLocalTs(specifier, file);
      if (!target) throw new Error(`cannot resolve "${specifier}" imported from ${file}`);
      rewrites.set(specifier, await transpileToDataUrl(target));
    } else {
      rewrites.set(specifier, import.meta.resolve(specifier));
    }
  }
  const rewritten = outputText.replace(SPECIFIER, (whole, prefix, quote, specifier) =>
    rewrites.has(specifier) ? `${prefix}${quote}${rewrites.get(specifier)}${quote}` : whole,
  );
  const url = dataUrl(rewritten);
  graph.set(file, url);
  return url;
}

async function loadTs(relativePath) {
  if (!tsc) {
    try {
      tsc = (await import("typescript")).default;
    } catch (err) {
      throw new Error("the `typescript` devDependency is not installed. Run `npm install`.", { cause: err });
    }
  }
  return import(await transpileToDataUrl(join(SRC, relativePath)));
}

const flags = await loadTs("lib/firestore/memberConductFlags.ts");
const {
  CONDUCT_FLAG_FIELD_LIMITS,
  EARLIER_FLAG_ID,
  FLAG_KIND_MEANS,
  addFlagEntry,
  changeFlagEntry,
  cleanReason,
  defaultLookAgainOn,
  isFlagDue,
  mintFlagEntryId,
  normalizeMemberConductFlag,
  parseFlagChange,
  parseFlagInput,
  projectFlagListForAdmin,
  projectFlagRecordForAdmin,
  removeFlagEntry,
  storedFlagDoc,
} = flags;

/** Comments stripped: several pins below ask "does the code do X", and the comments name the very things asserted. */
const codeOf = (...parts) =>
  readFileSync(join(SRC, ...parts), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const FLAG_ROUTE = ["app", "api", "admin", "members", "[uid]", "conduct-flag"];
const ADD_FILE = [...FLAG_ROUTE, "route.ts"];
const ENTRY_FILE = [...FLAG_ROUTE, "[entryId]", "route.ts"];
const OPEN_FILE = [...FLAG_ROUTE, "open", "route.ts"];
const LIST_FILE = ["app", "api", "admin", "flags", "open", "route.ts"];
const CHOICES_FILE = ["app", "api", "admin", "flags", "choices", "route.ts"];

const TODAY = "2027-03-17";
const AT = new Date("2027-03-17T10:00:00Z");
const ZACH = { uid: "zach", name: "Zach Levin" };
const ROWAN = { uid: "rowan", name: "Rowan Hale" };
const COURSE = { kind: "course", termId: "spring-term", intakeId: "intake-one", courseId: "course-one", runId: "run-one", label: "A course, a term" };
const OTHER_ABOUT = { kind: "other", label: "The welcome stall" };

const entryInput = (over = {}) => ({ kind: "deprioritise", about: COURSE, reason: "Missed the week three session and the week four work without a word.", lookAgainOn: "2027-05-19", ...over });

// ===========================================================================
// The stored shape
// ===========================================================================

test("SHAPE: a flag set before there were several reads as one entry of the plain kind, due on the day it is read", () => {
  const at = new Date("2026-11-09T10:00:00Z");
  const doc = normalizeMemberConductFlag("amara", { uid: "amara", flagged: true, reason: "Left two sessions early without a word.", byUid: "rowan", byName: "Rowan Hale", at }, TODAY);
  assert.equal(doc.earlier, true);
  assert.equal(doc.entries.length, 1);
  const [entry] = doc.entries;
  assert.equal(entry.id, EARLIER_FLAG_ID);
  assert.equal(entry.kind, "record");
  assert.deepEqual(entry.about, { kind: "other", label: "" });
  assert.equal(entry.reason, "Left two sessions early without a word.");
  assert.deepEqual([entry.setByUid, entry.setByName, entry.setAt], ["rowan", "Rowan Hale", at]);
  assert.deepEqual([entry.reasonByUid, entry.reasonByName, entry.reasonAt], ["rowan", "Rowan Hale", at]);
  assert.deepEqual([entry.changedByUid, entry.changedByName, entry.changedAt], [null, null, null]);
  assert.equal(entry.lookAgainOn, TODAY);
  assert.equal(isFlagDue(entry, TODAY), true);
  // A cleared one, left behind by an older write, is no flag.
  assert.deepEqual(normalizeMemberConductFlag("amara", { flagged: false, reason: "left behind" }, TODAY).entries, []);
  assert.deepEqual(normalizeMemberConductFlag("amara", {}, TODAY).entries, []);
});

test("SHAPE: a stored list keeps at most twenty, drops what is not an entry, and caps every field", () => {
  const many = Array.from({ length: 25 }, (_, n) => ({ id: `flag${n}abcdefg`.slice(0, 12), kind: "record", about: OTHER_ABOUT, reason: "x".repeat(600), setByUid: "zach", setByName: "Zach Levin", setAt: AT, lookAgainOn: "2027-10-13" }));
  const doc = normalizeMemberConductFlag("amara", { entries: [{ id: "not an id!" }, ...many] }, TODAY);
  assert.equal(doc.entries.length, CONDUCT_FLAG_FIELD_LIMITS.entries);
  assert.equal(doc.entries[0].reason.length, CONDUCT_FLAG_FIELD_LIMITS.reason);
  // Who wrote the words falls back to who set it, when a stored entry has none.
  assert.equal(doc.entries[0].reasonByName, "Zach Levin");
});

test("SHAPE: a write stores the whole document, so nothing of the earlier shape survives it", () => {
  const doc = normalizeMemberConductFlag("amara", { flagged: true, reason: "An earlier note.", byUid: "rowan", byName: "Rowan Hale", at: AT }, TODAY);
  const added = addFlagEntry(doc.entries, entryInput(), ZACH, AT, mintFlagEntryId());
  assert.equal(added.ok, true);
  const stored = storedFlagDoc("amara", added.entries, AT);
  assert.deepEqual(Object.keys(stored).sort(), ["entries", "uid", "updatedAt"]);
  assert.equal(stored.entries.length, 2);
  assert.equal(stored.entries[0].id, EARLIER_FLAG_ID);
  assert.equal(stored.entries[0].reason, "An earlier note.");
  assert.equal(stored.entries[0].setByUid, "rowan");
  assert.equal(stored.entries[0].lookAgainOn, TODAY);
  for (const entry of stored.entries) {
    assert.deepEqual(Object.keys(entry).sort(), [
      "about", "changedAt", "changedByName", "changedByUid", "id", "kind", "lookAgainOn", "reason",
      "reasonAt", "reasonByName", "reasonByUid", "setAt", "setByName", "setByUid",
    ]);
    assert.ok(Object.values(entry).every((value) => value !== undefined), "Firestore refuses undefined");
  }
});

test("SHAPE: an id is twelve letters and digits, never one already on the record", () => {
  const id = mintFlagEntryId(["abc"]);
  assert.match(id, /^[A-Za-z0-9]{12}$/);
  assert.notEqual(id, EARLIER_FLAG_ID);
});

// ===========================================================================
// What a write may say, and what it changes
// ===========================================================================

test("WRITE: a new flag needs its kind, what it is about, a reason and a day from today to five years on", () => {
  assert.equal(parseFlagInput(entryInput(), TODAY).ok, true);
  for (const bad of [
    { kind: "ban" },
    { kind: undefined },
    { about: { kind: "course", termId: "t" } },
    { about: { kind: "other", label: "   " } },
    { about: { kind: "event", eventId: "a/b", label: "An event" } },
    { reason: "   " },
    { lookAgainOn: "2026-12-31" },
    { lookAgainOn: "2032-03-18" },
    { lookAgainOn: "2027-02-31" },
  ]) {
    assert.equal(parseFlagInput(entryInput(bad), TODAY).ok, false, JSON.stringify(bad));
  }
  assert.equal(parseFlagInput(entryInput({ lookAgainOn: TODAY }), TODAY).ok, true);
});

test("WRITE: the reason keeps its newlines, loses control characters and is capped at the shared limit", () => {
  assert.equal(cleanReason("  Missed week two.\r\nThen week three.\u0007  "), "Missed week two.\nThen week three.");
  assert.equal(cleanReason("a\n\n\n\nb"), "a\n\nb");
  assert.equal(cleanReason("y".repeat(700)).length, CONDUCT_FLAG_FIELD_LIMITS.reason);
});

test("WRITE: a change is any of the four parts, or Keep it with a day; nothing is refused", () => {
  assert.deepEqual(parseFlagChange({ reason: "New words." }, TODAY), { ok: true, value: { reason: "New words." } });
  assert.equal(parseFlagChange({}, TODAY).ok, false);
  assert.equal(parseFlagChange({ keep: true }, TODAY).ok, false, "Keep it needs the day to look again");
  assert.deepEqual(parseFlagChange({ keep: true, lookAgainOn: "2027-10-13" }, TODAY), { ok: true, value: { lookAgainOn: "2027-10-13", keep: true } });
});

test("WRITE: twenty flags is the most a record holds", () => {
  let entries = [];
  for (let n = 0; n < CONDUCT_FLAG_FIELD_LIMITS.entries; n += 1) {
    const next = addFlagEntry(entries, entryInput(), ZACH, AT, mintFlagEntryId(entries.map((entry) => entry.id)));
    assert.equal(next.ok, true);
    entries = next.entries;
  }
  const refused = addFlagEntry(entries, entryInput(), ZACH, AT, "onemoreflag1");
  assert.equal(refused.ok, false);
  assert.equal(refused.status, 409);
});

test("WRITE: rewording by a second admin names them beside the admin who set it; a new kind names who changed it", () => {
  const added = addFlagEntry([], entryInput(), ZACH, AT, "firstflag001").entries;
  const later = new Date("2027-03-19T15:00:00Z");
  const reworded = changeFlagEntry(added, "firstflag001", { reason: "Missed the week three session, then wrote to say why." }, ROWAN, later).entries[0];
  assert.deepEqual([reworded.setByUid, reworded.setByName, reworded.setAt], ["zach", "Zach Levin", AT]);
  assert.deepEqual([reworded.reasonByUid, reworded.reasonByName, reworded.reasonAt], ["rowan", "Rowan Hale", later]);
  assert.equal(reworded.changedByUid, null, "new words are not a change of kind, about or day");
  const rekinded = changeFlagEntry([reworded], "firstflag001", { kind: "record" }, ZACH, later).entries[0];
  assert.deepEqual([rekinded.changedByUid, rekinded.changedByName], ["zach", "Zach Levin"]);
  assert.equal(rekinded.reasonByUid, "rowan");
  // The same words sent again change nothing.
  const same = changeFlagEntry([reworded], "firstflag001", { reason: reworded.reason }, ZACH, later).entries[0];
  assert.equal(same.reasonByUid, "rowan");
  // Keep it is recorded even when the day does not move.
  const kept = changeFlagEntry([reworded], "firstflag001", { keep: true, lookAgainOn: reworded.lookAgainOn }, ZACH, later).entries[0];
  assert.equal(kept.changedByUid, "zach");
  assert.equal(changeFlagEntry(added, "notthereabc1", { kind: "record" }, ZACH, later).ok, false);
});

test("WRITE: removing a flag takes it and its words; one that is not there is refused", () => {
  const added = addFlagEntry([], entryInput(), ZACH, AT, "firstflag001").entries;
  const removed = removeFlagEntry(added, "firstflag001");
  assert.deepEqual(removed, { ok: true, entries: [] });
  assert.equal(removeFlagEntry(added, "notthereabc1").ok, false);
});

test("DAYS: a new flag is looked at again at the next term's start after the one running, else six months on", () => {
  const terms = [
    { startsOn: "2026-10-12", endsOn: "2026-12-11" },
    { startsOn: "2027-01-18", endsOn: "2027-03-26" },
    { startsOn: "2027-05-10", endsOn: "2027-06-25" },
  ];
  assert.equal(defaultLookAgainOn(terms, "2027-02-10"), "2027-05-10");
  assert.equal(defaultLookAgainOn(terms, "2026-12-30"), "2027-06-30", "no term running");
  assert.equal(defaultLookAgainOn(terms, "2027-06-01"), "2027-12-01", "no term after the one running");
  assert.equal(defaultLookAgainOn([], "2027-08-31"), "2028-02-29");
});

// ===========================================================================
// What an admin is sent
// ===========================================================================

test("SENT: one person's record carries every flag with its reason and names, and no account id", () => {
  const added = addFlagEntry([], entryInput({ lookAgainOn: TODAY }), ZACH, AT, "firstflag001").entries;
  const reworded = changeFlagEntry(added, "firstflag001", { reason: "New words." }, ROWAN, new Date("2027-03-17T12:00:00Z")).entries;
  const openings = [
    { actorUid: "zach", actorName: "Zach Levin", at: new Date("2027-03-17T09:00:00Z"), where: "record" },
    { actorUid: "zach", actorName: "Zach Levin", at: new Date("2027-03-17T11:00:00Z"), where: "list" },
    { actorUid: "rowan", actorName: "Rowan Hale", at: new Date("2027-03-16T11:00:00Z"), where: "record" },
  ];
  const view = projectFlagRecordForAdmin(reworded, openings, TODAY);
  assert.deepEqual(Object.keys(view).sort(), ["entries", "openings"]);
  const [entry] = view.entries;
  assert.deepEqual(Object.keys(entry).sort(), [
    "about", "changedAt", "changedByName", "due", "id", "kind", "lookAgainOn", "reason", "reasonAt",
    "reasonByName", "reworded", "setAt", "setByName",
  ]);
  assert.equal(entry.reason, "New words.");
  assert.deepEqual([entry.setByName, entry.reasonByName, entry.reworded, entry.due], ["Zach Levin", "Rowan Hale", true, true]);
  assert.doesNotMatch(JSON.stringify(view), /"(zach|rowan)"/, "an account id reached the admin's answer");
  // Openings by admin and day: Zach's two today are one line.
  assert.deepEqual(
    view.openings.map((each) => [each.byName, each.day, each.count, each.where]),
    [["Zach Levin", TODAY, 2, ["record", "list"]], ["Rowan Hale", "2027-03-16", 1, ["record"]]],
  );
});

test("SENT: the Flags page carries whose, which kind, what about, who set it and when, and never a reason", () => {
  const entries = addFlagEntry([], entryInput({ lookAgainOn: "2027-02-24" }), ZACH, AT, "firstflag001").entries;
  const more = addFlagEntry(entries, entryInput({ kind: "prioritise", lookAgainOn: "2027-10-13" }), ROWAN, new Date("2027-03-18T10:00:00Z"), "secondflag01").entries;
  const { rows } = projectFlagListForAdmin([{ uid: "amara", name: "Amara Okafor", goBy: null, entries: more }], "2027-03-19");
  assert.deepEqual(rows.map((row) => [row.entryId, row.due]), [["firstflag001", true], ["secondflag01", false]], "those due come first");
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["about", "due", "entryId", "goBy", "kind", "lookAgainOn", "name", "setAt", "setByName", "uid"]);
  }
  assert.doesNotMatch(JSON.stringify(rows), /week three session|week four work/);
});

test("WORDS: what each kind does says only admins see it, and nothing of a marker for anybody else", () => {
  for (const words of Object.values(FLAG_KIND_MEANS)) assert.match(words, /Only admins see it\.$/);
  const everywhere = ["lib/firestore/memberConductFlags.ts", "features/admin/flags/FlagForm.tsx", "features/admin/flags/FlagsCard.tsx", "features/admin/flags/FlagsList.tsx"]
    .map((path) => readFileSync(join(SRC, path), "utf8"))
    .join("\n");
  assert.doesNotMatch(everywhere, /Talk to an admin first|reply|replies|is the flag the reason/i);
});

// ===========================================================================
// The form: the two lines by the reason box, exactly
// ===========================================================================

test("WORDS: by the reason box, the form's line about personal data and the quiet line, exactly", () => {
  const form = readFileSync(join(SRC, "features", "admin", "flags", "FlagForm.tsx"), "utf8");
  assert.ok(
    form.includes(
      'export const PERSONAL_DATA_LINE =\n  "This is personal data about a named person, and they can ask to see it. Leave out health information and allegations of crimes.";',
    ),
    "the form's line has drifted from its words",
  );
  const line = readFileSync(join(SRC, "components", "ui", "MayReadLine.tsx"), "utf8");
  assert.ok(line.includes('export const WRITE_AS_IF_READ = "Write this as if the person may read it.";'), "the quiet line has drifted from its words");
  // Both sit by the one box for a reason, and the box names both as what describes it.
  const flat = form.replace(/\s+/g, " ");
  assert.equal(flat.split("<CountedTextarea").length, 2, "a second box for a reason");
  const box = flat.indexOf("<CountedTextarea");
  const quiet = flat.indexOf("<MayReadLine id={mayRead} />");
  const personal = flat.indexOf("{PERSONAL_DATA_LINE}");
  assert.ok(box > -1 && quiet > box && personal > quiet, "the two lines are not by the reason box");
  assert.match(flat, /aria-describedby=\{`\$\{reasonHint\} \$\{mayRead\} \$\{personal\}`\}/);
  assert.ok(form.includes("Nobody is emailed."));
});

test("WORDS: the card is closed until Open, and says each opening is recorded", () => {
  const card = readFileSync(join(SRC, "features", "admin", "flags", "FlagsCard.tsx"), "utf8").replace(/\s+/g, " ");
  assert.ok(card.includes("Closed until you press Open. Each opening is recorded, with your name and the time."));
  assert.ok(card.includes("You opened this just now. Each opening is recorded."));
  // The card asks the server for nothing until a press: no request on mount.
  assert.doesNotMatch(card, /useEffect/);
});

// ===========================================================================
// Source pins on every route
// ===========================================================================

const ROUTES = {
  add: codeOf(...ADD_FILE),
  entry: codeOf(...ENTRY_FILE),
  open: codeOf(...OPEN_FILE),
  list: codeOf(...LIST_FILE),
  choices: codeOf(...CHOICES_FILE),
};

test("MODEL: every handler that writes calls the view-as guard before anything else", () => {
  for (const [name, code] of [["add", ROUTES.add], ["entry", ROUTES.entry], ["open", ROUTES.open], ["list", ROUTES.list]]) {
    for (const [, handler] of code.matchAll(/export async function (POST|PATCH|DELETE)\b/g)) {
      const body = code.slice(code.indexOf(`export async function ${handler}`));
      const guard = body.indexOf("assertNotImpersonating()");
      assert.ok(guard > -1, `${name} ${handler} does not call the view-as guard`);
      for (const later of ["getCurrentUser()", "requireAdmin()", "target(ctx)", "ctx.params", "req.json()", "getAdminDb()"]) {
        const at = body.indexOf(later);
        if (at > -1) assert.ok(at > guard, `${name} ${handler}: ${later} runs before the view-as guard`);
      }
    }
  }
  // The one GET writes nothing, so it needs no guard: it may read no flag.
  assert.doesNotMatch(ROUTES.choices, /["'`]memberConductFlags["'`]|["'`]recordOpenings["'`]|\.set\(|\.create\(|\.update\(|\.delete\(|\.commit\(/);
});

test("MODEL: no flag route answers a GET that reads a flag", () => {
  for (const code of [ROUTES.add, ROUTES.entry, ROUTES.open, ROUTES.list]) {
    assert.doesNotMatch(code, /export (async )?function GET/);
  }
});

test("MODEL: every write answers { ok, id } and nothing of any flag, and every refusal only an error", () => {
  for (const [name, code] of [["add", ROUTES.add], ["entry", ROUTES.entry]]) {
    const answers = [...code.matchAll(/NextResponse\.json\(\s*([\s\S]{0,60})/g)].map((m) => m[1]);
    assert.ok(answers.length > 4, `${name}: the scan found too few answers`);
    for (const answer of answers) {
      assert.ok(
        /^\{ error: /.test(answer) || /^\{ ok: true, id: [\w.]+ \}\)/.test(answer),
        `${name} answers something other than an error or { ok, id }: ${answer}`,
      );
    }
    // No write passes a flag, a list of them or a projection to its answer.
    assert.doesNotMatch(code, /NextResponse\.json\(\s*(project|normalize|current|next|flags|entries)/);
  }
});

test("MODEL: one person's record is recorded as opened before it is read, and stays shut when it cannot be", () => {
  const code = ROUTES.open;
  const order = [
    "assertNotImpersonating()",
    "getCurrentUser()",
    'actor.role !== "admin"',
    "uid === actor.uid",
    "getAdminDb()",
    'collection("users").doc(uid).get()',
    "openConductFlagRecorded(",
    'collection("memberConductFlags").doc(uid).get()',
    "projectFlagRecordForAdmin(",
  ].map((step) => [step, code.indexOf(step)]);
  for (const [step, at] of order) assert.ok(at > -1, `the opening route no longer does ${step}`);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i - 1][1] < order[i][1], `the opening route does ${order[i][0]} before ${order[i - 1][0]}`);
  assert.equal(code.split('collection("memberConductFlags")').length, 2, "the opening route reads a flag outside the recorded opening");
  assert.match(code, /if \(!opened\.ok\) return NextResponse\.json\(\{ error: NOT_RECORDED \}, \{ status: 500 \}\);/);
  assert.match(code, /where: "record"/);
});

test("MODEL: the Flags page is read, recorded as one opening naming everybody on it, and only then answered", () => {
  const code = ROUTES.list;
  const read = code.indexOf('collection("memberConductFlags").get()');
  const recorded = code.indexOf("recordConductFlagsListOpened(");
  const answered = code.indexOf("projectFlagListForAdmin(");
  assert.ok(read > -1 && read < recorded && recorded < answered);
  assert.match(code, /if \(!recorded\) return NextResponse\.json\(\{ error: NOT_RECORDED \}, \{ status: 500 \}\);/);
  assert.match(code, /where: "flags-page"/);
  assert.match(code, /\.filter\(\(doc\) => doc\.id !== actor\.uid\)/, "the admin's own row is not left out of their list");
});

// ===========================================================================
// The tree: who reads a flag
// ===========================================================================

/**
 * WHO READS A FLAG. Every file under `src` whose code names the collection,
 * a projection, a flag route, the opening writers or the flag screens is
 * listed with what it does, both ways. A reader of the collection is held to
 * an opening writer; a writer to `{ ok, id }` (above). A screen a reviewer or
 * a member is served that starts reading a flag fails here until somebody
 * decides, and the privacy policy with it.
 */
const FLAG_READERS = new Map([
  ["app/api/admin/members/[uid]/conduct-flag/route.ts", { does: "writes", why: "adds a flag to a member's record; admin-only, answers { ok, id } and records an opening before the one refusal that says the record is full" }],
  ["app/api/admin/members/[uid]/conduct-flag/[entryId]/route.ts", { does: "writes", why: "changes or removes one flag; admin-only, answers { ok, id } and nothing of a flag" }],
  ["app/api/admin/members/[uid]/conduct-flag/open/route.ts", { does: "opens", why: "the one route that reads one person's flags: an admin's opening, recorded first" }],
  ["app/api/admin/flags/open/route.ts", { does: "opens", why: "the Flags page: every flag by kind, recorded as one opening naming everybody on it before it is answered" }],
  ["app/(app)/admin/(admin-only)/flags/page.tsx", { does: "screen", why: "the Flags page, behind the admin-only layout; it reads nothing on the server and draws the list" }],
  ["features/admin/flags/FlagsCard.tsx", { does: "screen", why: "the Flags card on a person's record in the admin area, closed until an admin presses Open" }],
  ["features/admin/flags/FlagsList.tsx", { does: "screen", why: "the Flags page's list, drawn from the route that records its opening" }],
  ["features/admin/flags/flagCalls.ts", { does: "screen", why: "the admin screens' calls to the flag routes, and nothing else" }],
  ["features/admin/MemberItem.tsx", { does: "screen", why: "draws the Flags card on a person's record in the admin area, behind the admin-only page gate, never on the admin's own" }],
  ["lib/firestore/accountDeletion.ts", { does: "deletes", why: "deleting an account deletes its flags at the uid, and reads nothing of them back" }],
]);
/** The collection's own module: it defines the shape and the projections and reads nothing. */
const FLAG_HOME = "lib/firestore/memberConductFlags.ts";
const NAMES_A_FLAG =
  /["'`]memberConductFlags["'`]|\bprojectFlag(?:Record|List)ForAdmin\b|\bFlagsCard\b|\bFlagsList\b|\/conduct-flag\b|\/api\/admin\/flags\b|\bopenConductFlagRecorded\b|\brecordConductFlagsListOpened\b|\bconductFlagOpeningsOf\b/;
/** Where a flag may be named: the admin area, and the account deletion. */
const ADMIN_AREA = ["app/api/admin/", "features/admin/", "app/(app)/admin/(admin-only)/"];

test("TREE: every file that names a flag is listed, and every listed file still names one", async () => {
  const { walkSource } = await import("./lib/functionScan.mjs");
  const { stripSource } = await import("./lib/stripSource.mjs");
  const found = [];
  let files = 0;
  for (const full of walkSource(SRC)) {
    files += 1;
    const code = stripSource(readFileSync(full, "utf8"), { keepStrings: true });
    if (!NAMES_A_FLAG.test(code)) continue;
    const path = full.slice(SRC.length + 1).split("\\").join("/");
    if (path !== FLAG_HOME && path !== "lib/firestore/recordOpenings.ts") found.push(path);
  }
  assert.ok(files > 1000, `read ${files} files: the walk reached too little of the tree`);
  assert.deepEqual(
    found.filter((path) => !FLAG_READERS.has(path)),
    [],
    "These name a flag and are not listed. Only admins see a flag, its kind or that one exists: a page or a route " +
      "a reviewer, a lead, a facilitator or a member is served must not read one, and the privacy policy says so.",
  );
  assert.deepEqual([...FLAG_READERS.keys()].filter((path) => !found.includes(path)), [], "a listed file no longer names a flag");
  for (const [path, { does, why }] of FLAG_READERS) {
    assert.ok(why.length >= 40, `${path}: a reason is missing or too short to be one`);
    assert.ok(
      ADMIN_AREA.some((prefix) => path.startsWith(prefix)) || path === "lib/firestore/accountDeletion.ts",
      `${path} is outside the admin area`,
    );
    const code = stripSource(readFileSync(join(SRC, path), "utf8"), { keepStrings: true });
    // Every route that reads the collection writes an opening; nothing else reads it.
    if (/collection\(\s*["'`]memberConductFlags["'`]\s*\)[\s\S]{0,40}\.get\(\)/.test(code) && does !== "deletes") {
      assert.ok(["opens", "writes"].includes(does), `${path} reads a flag and is neither an opening nor a write`);
      if (does === "opens") assert.match(code, /openConductFlagRecorded\(|recordConductFlagsListOpened\(/, `${path} reads a flag without recording an opening`);
    }
    // A screen never reaches the database itself.
    if (does === "screen") assert.doesNotMatch(code, /["'`]memberConductFlags["'`]|firebase\/firestore|getAdminDb/, `${path} reaches the collection`);
  }
});

// ===========================================================================
// THE HANDLERS, as every kind of reader
// ===========================================================================

const REASON = "Missed three sessions without a word and handed in nothing for week four.";
const OLD_REASON = "Left two sessions early without a word.";
const ROWAN_REASON = "Ran the welcome stall twice and brought two friends along.";

/** A day this many days from now, in London, as the routes read today. */
function dayAhead(days) {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

/** Every kind of reader the other suites of this surface use, by uid. None but the two admins is one. */
const PERSONAS = {
  member: { role: "member", name: "Dev Patel" },
  subject: { role: "member", name: "Amara Okafor" },
  facilitator: { role: "member", name: "Fola Adeyemi" },
  reviewer: { role: "committee", su: true, reviewer: true, name: "Lloyd Brandon" },
  lead: { role: "committee", su: true, reviewer: true, name: "Claudia Reyes" },
  committee: { role: "committee", su: false, name: "Cora Lind" },
  suCommittee: { role: "committee", su: true, name: "Yusuf Demir" },
  membership: { role: "member", name: "Mona Field", permissions: { manageMembership: true } },
  courseDrafter: { role: "member", name: "Dina Shah", permissions: { draftCourse: true } },
  pending: { role: "pending", name: "Wen Zhao" },
};
const UID_OF = { member: "dev", subject: "amara", facilitator: "fola", reviewer: "lloyd", lead: "claudia", committee: "cora", suCommittee: "yusuf", membership: "mona", courseDrafter: "dina", pending: "wen" };

async function flagWorld() {
  const { makeWorld, CAST } = await import("./lib/handoverWorld.mjs");
  const { session, userDoc } = await import("./lib/applicationsSmallTerm.mjs");
  const w = makeWorld("__flags");
  const route = {
    add: await w.loadTs(join(...ADD_FILE)),
    entry: await w.loadTs(join(...ENTRY_FILE)),
    open: await w.loadTs(join(...OPEN_FILE)),
    list: await w.loadTs(join(...LIST_FILE)),
    choices: await w.loadTs(join(...CHOICES_FILE)),
  };
  const seed = {
    "users/zach": userDoc(session("zach", "admin", false, "Zach Levin")),
    "users/rowan": userDoc(session("rowan", "admin", false, "Rowan Hale")),
    // A facilitator holds a group; the routes ask only the role, so this is
    // the facilitator as every other suite has one.
    "courseGroups/group-one": { runId: "run-one", facilitatorUids: ["fola"], name: "Group one" },
  };
  for (const [key, persona] of Object.entries(PERSONAS)) {
    const uid = UID_OF[key];
    const who = session(uid, persona.role, persona.su === true, persona.name);
    seed[`users/${uid}`] = userDoc(who, persona.reviewer ? { admissionsReviewer: true } : {});
    if (persona.permissions) CAST[uid] = { ...who, permissions: { ...who.permissions, ...persona.permissions } };
  }
  // Rowan flagged Zach, an admin; Zach flagged Amara. Dev has none.
  const entry = (id, kind, reason, by, about = OTHER_ABOUT) => ({
    id, kind, about, reason,
    setByUid: by.uid, setByName: by.name, setAt: AT,
    reasonByUid: by.uid, reasonByName: by.name, reasonAt: AT,
    changedByUid: null, changedByName: null, changedAt: null,
    lookAgainOn: "2099-03-17",
  });
  seed["memberConductFlags/zach"] = { uid: "zach", entries: [entry("rowanflag001", "record", ROWAN_REASON, ROWAN)], updatedAt: AT };
  seed["memberConductFlags/amara"] = { uid: "amara", entries: [entry("zachflag0001", "deprioritise", REASON, ZACH, COURSE)], updatedAt: AT };
  w.reset(seed);
  const openings = () =>
    w.world.db
      .paths()
      .filter((path) => path.startsWith("recordOpenings/"))
      .map((path) => w.world.db.read(path));
  return { w, route, openings, entry };
}

/** Nothing of a flag: no reason, no kind, no setter's name, no entry id. */
const NOTHING_OF_A_FLAG = /Missed three sessions|week four|welcome stall|Left two sessions|Deprioritise|deprioritise|Prioritise|prioritise|For the record|Zach Levin|Rowan Hale|zachflag0001|rowanflag001|earlierflag0|"record"|lookAgainOn|entries|rows/;

test("HANDLER: nobody but an admin is sent anything, the person a flag is about included, and nothing is written", async () => {
  const { w, route } = await flagWorld();
  const asks = [
    ["open the record", route.open.POST, { uid: "amara" }, undefined],
    ["draw the list", route.list.POST, {}, undefined],
    ["read the choices", route.choices.GET, {}, undefined],
    ["add a flag", route.add.POST, { uid: "amara" }, entryInput({ lookAgainOn: dayAhead(30) })],
    ["change a flag", route.entry.PATCH, { uid: "amara", entryId: "zachflag0001" }, { reason: "New words." }],
    ["remove a flag", route.entry.DELETE, { uid: "amara", entryId: "zachflag0001" }, undefined],
  ];
  const before = w.everything();
  for (const [what, handler, params, body] of asks) {
    const nobody = await w.call(null, handler, params, { body });
    assert.equal(nobody.status, 401, `signed out, ${what}`);
    assert.deepEqual(Object.keys(nobody.body), ["error"]);
    // Every one of them asks about Amara's record, Amara included.
    for (const key of Object.keys(PERSONAS)) {
      const uid = UID_OF[key];
      const answer = await w.call(uid, handler, params, { body });
      assert.equal(answer.status, 403, `${key} could ${what}: ${JSON.stringify(answer.body)}`);
      assert.deepEqual(Object.keys(answer.body), ["error"], `${key}, ${what}`);
      assert.doesNotMatch(JSON.stringify(answer.body), NOTHING_OF_A_FLAG, `${key} was told something of a flag when asking to ${what}`);
    }
  }
  assert.equal(w.everything(), before, "a refusal wrote something");
});

test("HANDLER: an admin is never sent their own flags, nor may write them, and a view-as session is refused", async () => {
  const { w, route } = await flagWorld();
  const before = w.everything();
  const own = [
    await w.call("zach", route.open.POST, { uid: "zach" }),
    await w.call("zach", route.add.POST, { uid: "zach" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) }),
    await w.call("zach", route.entry.PATCH, { uid: "zach", entryId: "rowanflag001" }, { body: { reason: "Mine now." } }),
    await w.call("zach", route.entry.DELETE, { uid: "zach", entryId: "rowanflag001" }),
  ];
  for (const answer of own) {
    assert.equal(answer.status, 400);
    assert.deepEqual(Object.keys(answer.body), ["error"]);
    assert.doesNotMatch(JSON.stringify(answer.body), NOTHING_OF_A_FLAG);
  }
  assert.equal(w.everything(), before, "a refusal on the admin's own record wrote something");
  // The same answer whether a flag is there or not.
  w.world.db.seed("memberConductFlags/zach", {});
  assert.deepEqual((await w.call("zach", route.open.POST, { uid: "zach" })).body, own[0].body);

  const unchanged = w.everything();
  for (const [handler, params, body] of [
    [route.open.POST, { uid: "amara" }],
    [route.list.POST, {}],
    [route.add.POST, { uid: "amara" }, entryInput({ lookAgainOn: dayAhead(30) })],
    [route.entry.PATCH, { uid: "amara", entryId: "zachflag0001" }, { reason: "New words." }],
    [route.entry.DELETE, { uid: "amara", entryId: "zachflag0001" }],
  ]) {
    const viewing = await w.call("zach", handler, params, { body, viewAs: true });
    assert.equal(viewing.status, 403);
    assert.doesNotMatch(JSON.stringify(viewing.body), NOTHING_OF_A_FLAG);
  }
  assert.equal(w.everything(), unchanged, "a view-as request wrote something");
});

test("HANDLER: opening a record records who, whose, where and when first, then answers every flag and the openings", async () => {
  const { w, route, openings } = await flagWorld();
  const opened = await w.call("rowan", route.open.POST, { uid: "amara" });
  assert.equal(opened.status, 200);
  assert.deepEqual(Object.keys(opened.body).sort(), ["entries", "openings"]);
  assert.equal(opened.body.entries[0].reason, REASON);
  assert.equal(opened.body.entries[0].setByName, "Zach Levin");
  assert.deepEqual(opened.body.openings.map((each) => [each.byName, each.count, each.where]), [["Rowan Hale", 1, ["record"]]], "this opening is not in its own answer");
  const rows = openings();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["actorName", "actorUid", "kind", "openedAt", "subjectUid", "where"]);
  assert.deepEqual([rows[0].kind, rows[0].actorUid, rows[0].actorName, rows[0].subjectUid, rows[0].where], ["conduct-flag", "rowan", "Rowan Hale", "amara", "record"]);
  assert.doesNotMatch(JSON.stringify(rows), /Missed three|week four/, "an opening keeps something a flag says");
  // Opening it again is another opening; somebody with no flag is opened too.
  await w.call("rowan", route.open.POST, { uid: "amara" });
  const none = await w.call("rowan", route.open.POST, { uid: "dev" });
  assert.equal(none.status, 200);
  assert.deepEqual(none.body.entries, []);
  assert.equal(openings().length, 3);
  // A made-up id records nothing.
  const before = w.everything();
  assert.equal((await w.call("rowan", route.open.POST, { uid: "nobody-here" })).status, 404);
  assert.equal(w.everything(), before);
});

test("HANDLER: when an opening cannot be recorded, nothing of a record or a list is read or answered", async () => {
  const { w, route, openings } = await flagWorld();
  const db = w.world.db;
  const collection = db.collection;
  const batch = db.batch;
  const asked = [];
  db.collection = (name) => {
    asked.push(name);
    if (name !== "recordOpenings") return collection(name);
    return { doc: () => ({ create: async () => { throw new Error("the record of openings refused the write"); } }) };
  };
  db.batch = () => ({ create: () => {}, commit: async () => { throw new Error("the record of openings refused the write"); } });
  const mute = console.error;
  console.error = () => {};
  try {
    const record = await w.call("rowan", route.open.POST, { uid: "amara" });
    assert.equal(record.status, 500);
    assert.deepEqual(Object.keys(record.body), ["error"]);
    assert.doesNotMatch(JSON.stringify(record.body), NOTHING_OF_A_FLAG);
    assert.ok(!asked.includes("memberConductFlags"), "a record was read though its opening was never recorded");
    const list = await w.call("rowan", route.list.POST, {});
    assert.equal(list.status, 500);
    assert.deepEqual(Object.keys(list.body), ["error"]);
    assert.doesNotMatch(JSON.stringify(list.body), NOTHING_OF_A_FLAG);
    assert.doesNotMatch(JSON.stringify(list.body), /Amara|Okafor/);
  } finally {
    db.collection = collection;
    db.batch = batch;
    console.error = mute;
  }
  assert.equal(openings().length, 0);
});

test("HANDLER: the Flags page is one opening naming everybody on it, never the admin's own row, and never a reason", async () => {
  const { w, route, openings } = await flagWorld();
  const drawn = await w.call("zach", route.list.POST, {});
  assert.equal(drawn.status, 200);
  assert.deepEqual(Object.keys(drawn.body), ["rows"]);
  assert.deepEqual(drawn.body.rows.map((row) => [row.uid, row.name, row.kind]), [["amara", "Amara Okafor", "deprioritise"]], "Zach's own flag reached Zach's list");
  assert.doesNotMatch(JSON.stringify(drawn.body), /Missed three|week four|welcome stall/);
  const rows = openings();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["actorName", "actorUid", "kind", "openedAt", "subjectUids", "where"]);
  assert.deepEqual([rows[0].kind, rows[0].actorUid, rows[0].subjectUids, rows[0].where], ["conduct-flags-list", "zach", ["amara"], "flags-page"]);
  // Rowan's list names both, Zach included.
  await w.call("rowan", route.list.POST, {});
  assert.deepEqual(openings()[1].subjectUids.sort(), ["amara", "zach"]);
  // Each drawing is another opening, and shows in "Opened by" on the record.
  const record = await w.call("rowan", route.open.POST, { uid: "amara" });
  assert.deepEqual(record.body.openings.map((each) => each.byName).sort(), ["Rowan Hale", "Zach Levin"]);
  assert.ok(record.body.openings.find((each) => each.byName === "Rowan Hale").where.includes("list"));
});

test("HANDLER: a list with nobody on it records nothing, and the choices for a new flag record nothing", async () => {
  const { w, route, openings } = await flagWorld();
  w.world.db.seed("memberConductFlags/amara", {});
  w.world.db.seed("memberConductFlags/zach", {});
  const empty = await w.call("rowan", route.list.POST, {});
  assert.deepEqual(empty.body, { rows: [] });
  assert.equal(openings().length, 0);
  const before = w.everything();
  const choices = await w.call("rowan", route.choices.GET, {});
  assert.equal(choices.status, 200);
  assert.deepEqual(Object.keys(choices.body).sort(), ["courses", "events", "lookAgainOn"]);
  assert.match(choices.body.lookAgainOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(w.everything(), before, "reading the choices wrote something");
});

test("HANDLER: every write answers { ok, id } and nothing else, and records no opening", async () => {
  const { w, route, openings } = await flagWorld();
  const added = await w.call("rowan", route.add.POST, { uid: "amara" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.deepEqual(Object.keys(added.body).sort(), ["id", "ok"]);
  assert.equal(added.body.ok, true);
  const stored = w.world.db.read("memberConductFlags/amara");
  assert.deepEqual(stored.entries.map((each) => each.id), ["zachflag0001", added.body.id]);
  const changed = await w.call("rowan", route.entry.PATCH, { uid: "amara", entryId: added.body.id }, { body: { kind: "record" } });
  assert.deepEqual(changed.body, { ok: true, id: added.body.id });
  const removed = await w.call("rowan", route.entry.DELETE, { uid: "amara", entryId: added.body.id });
  assert.deepEqual(removed.body, { ok: true, id: added.body.id });
  for (const answer of [added, changed, removed]) assert.doesNotMatch(JSON.stringify(answer.body), NOTHING_OF_A_FLAG);
  assert.equal(openings().length, 0, "a write recorded an opening");
  // A refusal of a write says nothing of the record either.
  const gone = await w.call("rowan", route.entry.PATCH, { uid: "amara", entryId: "notthereabc1" }, { body: { kind: "record" } });
  assert.equal(gone.status, 404);
  assert.deepEqual(Object.keys(gone.body), ["error"]);
  assert.equal((await w.call("rowan", route.add.POST, { uid: "nobody-here" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) })).status, 404);
});

test("HANDLER: rewording by a second admin shows both names; removing deletes the words and keeps the openings", async () => {
  const { w, route, openings } = await flagWorld();
  const reworded = await w.call("rowan", route.entry.PATCH, { uid: "amara", entryId: "zachflag0001" }, { body: { reason: "Missed three sessions, then wrote to say why." } });
  assert.equal(reworded.status, 200);
  const opened = await w.call("rowan", route.open.POST, { uid: "amara" });
  const [entry] = opened.body.entries;
  assert.deepEqual([entry.setByName, entry.reasonByName, entry.reworded], ["Zach Levin", "Rowan Hale", true]);
  const stored = w.world.db.read("memberConductFlags/amara").entries[0];
  assert.deepEqual([stored.setByUid, stored.reasonByUid], ["zach", "rowan"]);
  // Removing the only flag takes the document; the opening stays.
  const removed = await w.call("rowan", route.entry.DELETE, { uid: "amara", entryId: "zachflag0001" });
  assert.equal(removed.status, 200);
  assert.equal(w.world.db.read("memberConductFlags/amara"), undefined);
  assert.equal(openings().length, 1);
  assert.doesNotMatch(w.everything(), /Missed three sessions/, "a removed flag's words are still stored");
  const after = await w.call("rowan", route.open.POST, { uid: "amara" });
  assert.deepEqual(after.body.entries, []);
  assert.equal(after.body.openings[0].count, 2, "the openings did not outlast the flag");
});

test("HANDLER: a flag set before there were several reads as one entry and moves into the list on the first write, nothing lost", async () => {
  const { w, route } = await flagWorld();
  const at = new Date("2026-11-09T10:00:00Z");
  w.world.db.seed("memberConductFlags/dev", { uid: "dev", flagged: true, reason: OLD_REASON, byUid: "rowan", byName: "Rowan Hale", at });
  const opened = await w.call("zach", route.open.POST, { uid: "dev" });
  assert.equal(opened.body.entries.length, 1);
  const [earlier] = opened.body.entries;
  assert.deepEqual([earlier.id, earlier.kind, earlier.reason, earlier.setByName, earlier.due], [EARLIER_FLAG_ID, "record", OLD_REASON, "Rowan Hale", true]);
  // Not written by reading it.
  assert.equal(w.world.db.read("memberConductFlags/dev").flagged, true);
  const added = await w.call("zach", route.add.POST, { uid: "dev" }, { body: entryInput({ kind: "prioritise", lookAgainOn: dayAhead(60) }) });
  assert.equal(added.status, 200);
  const stored = w.world.db.read("memberConductFlags/dev");
  assert.deepEqual(Object.keys(stored).sort(), ["entries", "uid", "updatedAt"]);
  assert.equal(stored.entries.length, 2);
  const moved = stored.entries[0];
  assert.deepEqual([moved.id, moved.kind, moved.reason, moved.setByUid, moved.setByName], [EARLIER_FLAG_ID, "record", OLD_REASON, "rowan", "Rowan Hale"]);
  assert.equal(new Date(moved.setAt).getTime(), at.getTime());
  // And it can be changed by its id before or after it moved.
  const changed = await w.call("zach", route.entry.PATCH, { uid: "dev", entryId: EARLIER_FLAG_ID }, { body: { kind: "deprioritise" } });
  assert.equal(changed.status, 200);
  assert.equal(w.world.db.read("memberConductFlags/dev").entries[0].kind, "deprioritise");
});

test("HANDLER: twenty flags is the most; saying so is an opening, recorded first, and shut when it cannot be", async () => {
  const { w, route, openings, entry } = await flagWorld();
  const full = Array.from({ length: 20 }, (_, n) => entry(`fullflag${String(n).padStart(4, "0")}`, "record", "A note.", ZACH));
  w.world.db.seed("memberConductFlags/dev", { uid: "dev", entries: full, updatedAt: AT });
  const refused = await w.call("rowan", route.add.POST, { uid: "dev" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) });
  assert.equal(refused.status, 409);
  assert.deepEqual(Object.keys(refused.body), ["error"]);
  assert.equal(openings().length, 1);
  assert.deepEqual([openings()[0].kind, openings()[0].subjectUid, openings()[0].where], ["conduct-flag", "dev", "record"]);
  assert.equal(w.world.db.read("memberConductFlags/dev").entries.length, 20);
  // When that opening cannot be recorded, the refusal says nothing of the record.
  const db = w.world.db;
  const collection = db.collection;
  db.collection = (name) => (name === "recordOpenings" ? { doc: () => ({ create: async () => { throw new Error("refused"); } }) } : collection(name));
  const mute = console.error;
  console.error = () => {};
  try {
    const shut = await w.call("rowan", route.add.POST, { uid: "dev" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) });
    assert.equal(shut.status, 500);
    assert.doesNotMatch(JSON.stringify(shut.body), /20|holds|most/);
  } finally {
    db.collection = collection;
    console.error = mute;
  }
});
