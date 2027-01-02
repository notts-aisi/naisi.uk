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
  flagOthersSee,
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
    // Two showings of the marker to a lead on one day, and one to a reviewer the day before: apart from the openings.
    // A reviewer is no longer shown the marker; a row recorded before that is drawn as it was recorded, a name and a
    // day like any other, with nothing to say whether a lead or a reviewer was shown it.
    { actorUid: "tess", actorName: "Tess Okoro", at: new Date("2027-03-17T10:00:00Z"), where: "marker" },
    { actorUid: "tess", actorName: "Tess Okoro", at: new Date("2027-03-17T10:30:00Z"), where: "marker" },
    { actorUid: "lloyd", actorName: "Lloyd Brandon", at: new Date("2027-03-16T15:00:00Z"), where: "marker" },
  ];
  const view = projectFlagRecordForAdmin(reworded, openings, TODAY);
  // CHANGED ON PURPOSE: the record also says who was shown the marker about the person, apart from the openings.
  assert.deepEqual(Object.keys(view).sort(), ["entries", "openings", "shown"]);
  const [entry] = view.entries;
  assert.deepEqual(Object.keys(entry).sort(), [
    "about", "changedAt", "changedByName", "due", "id", "kind", "lookAgainOn", "reason", "reasonAt",
    "reasonByName", "reworded", "setAt", "setByName",
  ]);
  assert.equal(entry.reason, "New words.");
  assert.deepEqual([entry.setByName, entry.reasonByName, entry.reworded, entry.due], ["Zach Levin", "Rowan Hale", true, true]);
  assert.doesNotMatch(JSON.stringify(view), /"(zach|rowan|tess|lloyd)"/, "an account id reached the admin's answer");
  // Openings by admin and day: Zach's two today are one line. A showing of the marker is never one of them.
  assert.deepEqual(
    view.openings.map((each) => [each.byName, each.day, each.count, each.where]),
    [["Zach Levin", TODAY, 2, ["record", "list"]], ["Rowan Hale", "2027-03-16", 1, ["record"]]],
  );
  // Who was shown the marker, by person and day, with how many times: never where, never why.
  assert.deepEqual(view.shown, [
    { byName: "Tess Okoro", day: TODAY, count: 2 },
    { byName: "Lloyd Brandon", day: "2027-03-16", count: 1 },
  ]);
});

test("SENT: the Flags page carries whose, which kind, what about, who set it and when, and never a reason", () => {
  const entries = addFlagEntry([], entryInput({ lookAgainOn: "2027-02-24" }), ZACH, AT, "firstflag001").entries;
  const more = addFlagEntry(entries, entryInput({ kind: "prioritise", lookAgainOn: "2027-10-13" }), ROWAN, new Date("2027-03-18T10:00:00Z"), "secondflag01").entries;
  const { rows } = projectFlagListForAdmin([{ uid: "amara", name: "Amara Okafor", goBy: null, accountGone: false, entries: more }], "2027-03-19");
  assert.deepEqual(rows.map((row) => [row.entryId, row.due]), [["firstflag001", true], ["secondflag01", false]], "those due come first");
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["about", "accountGone", "due", "entryId", "goBy", "kind", "lookAgainOn", "name", "setAt", "setByName", "uid"]);
  }
  assert.doesNotMatch(JSON.stringify(rows), /week three session|week four work/);
});

// CHANGED ON PURPOSE: this said every kind ends "Only admins see it." and that the flag screens say nothing of a
// marker. With the marker built, a Deprioritise flag shows leads "Talk to an admin first" on the person's
// applications, so the form and the record now say so for that kind alone, in the words the admin screens were drawn
// with, and the other two kinds keep theirs.
// CHANGED ON PURPOSE: these said leads AND REVIEWERS see the marker. A reviewer is never shown it now (the intake's
// standing leads alone are), so the three sentences say leads, and nothing else of them changed.
test("WORDS: Prioritise and For the record say only admins see them; Deprioritise says leads see only the marker, never the reason", () => {
  assert.equal(FLAG_KIND_MEANS.prioritise, "Consider first for places, facilitating and the incubators. Only admins see it.");
  assert.equal(FLAG_KIND_MEANS.record, "No effect. A fact worth keeping. Only admins see it.");
  assert.equal(FLAG_KIND_MEANS.deprioritise, "Consider after others. On their applications, leads see only “Talk to an admin first”.");
  // On a person's record, the row that says what others see: on a Deprioritise flag alone, and never the reason.
  assert.equal(flagOthersSee("deprioritise", "Amara"), "Leads see “Talk to an admin first” on Amara’s applications. Never the reason.");
  assert.equal(flagOthersSee("prioritise", "Amara"), null);
  assert.equal(flagOthersSee("record", "Amara"), null);
  const card0 = readFileSync(join(SRC, "features", "admin", "flags", "FlagsCard.tsx"), "utf8").replace(/\s+/g, " ");
  assert.ok(
    card0.includes("{flagOthersSee(entry.kind, firstName) && ( <> <dt>Others see</dt> <dd>{flagOthersSee(entry.kind, firstName)}</dd> </> )}"),
    "the record no longer says what others see on a Deprioritise flag",
  );
  // ADDED: the line under who was shown the marker says who is shown it: leads, and never a reviewer.
  assert.ok(
    card0.includes("<p className={styles.quiet}>Leads deciding on {firstName}’s applications see this, and never the flags.</p>"),
    "the card's line under who was shown the marker changed",
  );
  const cardLines = card0.match(/<p className=\{styles\.quiet\}>[^<]*<\/p>/g) ?? [];
  assert.ok(cardLines.length >= 3, "the card's quiet lines were not found");
  assert.doesNotMatch(
    [FLAG_KIND_MEANS.deprioritise, flagOthersSee("deprioritise", "Amara"), ...cardLines].join("\n"),
    /reviewer/i,
    "an admin is told a reviewer sees the marker",
  );
  // The marker's words come from the marker's own file, never a copy.
  assert.match(readFileSync(join(SRC, "lib", "firestore", "memberConductFlags.ts"), "utf8"), /import \{ TALK_TO_AN_ADMIN_FIRST \} from "@\/lib\/applications\/intakes\/decide\/adminFirstWords";/);
  const everywhere = ["lib/firestore/memberConductFlags.ts", "features/admin/flags/FlagForm.tsx", "features/admin/flags/FlagsCard.tsx", "features/admin/flags/FlagsList.tsx"]
    .map((path) => readFileSync(join(SRC, path), "utf8"))
    .join("\n");
  assert.doesNotMatch(everywhere, /Talk to an admin first|reply|replies|is the flag the reason/i);
  // The card names the marker once, from the marker's own words, as the heading of who was shown it.
  const card = readFileSync(join(SRC, "features", "admin", "flags", "FlagsCard.tsx"), "utf8");
  assert.equal(card.split("TALK_TO_AN_ADMIN_FIRST").length - 1, 2, "the card names the marker somewhere besides the heading of who was shown it");
  assert.ok(card.includes("Shown “{TALK_TO_AN_ADMIN_FIRST}”"));
  assert.match(card, /import \{ TALK_TO_AN_ADMIN_FIRST \} from "@\/lib\/applications\/intakes\/decide\/adminFirstWords";/);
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
  // CHANGED ON PURPOSE: where it was opened from is the body, read for it after who may and after the member is
  // found to be there (a made-up id is "no member" whatever is sent with it), and before anything of a flag is
  // read or recorded: none is the record itself, exactly { where: "application" } the strip beside an
  // application, and anything else a 400 (the handlers below run each).
  const where = code.indexOf("const where = whereOpened(");
  assert.ok(
    where > code.indexOf("uid === actor.uid") && where > code.indexOf("if (!member.exists)") && where < code.indexOf("openConductFlagRecorded("),
    "the body is read out of order",
  );
  assert.match(code, /if \(!where\) return NextResponse\.json\(\{ error: BODY_NOT_READ \}, \{ status: 400 \}\);/);
  assert.match(code, /if \(body\.trim\(\) === ""\) return "record";/);
  assert.match(code, /keys\.length === 1 && keys\[0\] === "where" && \(parsed as \{ where: unknown \}\)\.where === "application" \? "application" : null/);
  assert.match(code, /subjectUid: uid, where \}/);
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
// The tree: who reaches a flag, and what every write answers
// ===========================================================================

/**
 * WHO REACHES A FLAG. Every file under `src` that names the collection (as
 * a string, a local constant or an exported one), imports a constant that
 * holds its name under any name, imports anything of the flags' own module,
 * or names a projection, a flag route, the opening writers or the flag
 * screens is listed here with what it does, both ways:
 *
 *  - `opens`: reads the collection and records an opening before it answers.
 *  - `writes`: reads and writes the collection inside a transaction and
 *    answers `{ ok, id }` or an error, nothing else (held below, handler by
 *    handler).
 *  - `deletes`: the account deletion, which deletes a record at the uid and
 *    answers nothing of it.
 *  - `log`: the record of openings, which never names the collection.
 *  - `screen`: a page, a component or the browser's calls; never reaches the
 *    collection or the database.
 *  - `other`: a server file that imports the flags' module for something
 *    that is not a flag (a day, a word) and never reaches the collection.
 *
 * THE MARKER, where an intake's lead decides on somebody's application (a
 * reviewer's page asks it too and is never shown it), adds four kinds, each allowed outside the admin area only at the exact
 * paths in `MARKER_PLACES`:
 *
 *  - `marker`: the marker function's own file. It reads one record by id and
 *    exports one function that returns one boolean (run below for every kind
 *    of record).
 *  - `shows`: a server file that calls the marker function and answers the
 *    marker only after recording a showing of it (held below, in order).
 *  - `decides`: a deciding writer that asks whether a decision waits for an
 *    admin inside its own transaction, after who may decide, and answers that
 *    only through the refusal that records the showing first.
 *  - `shows-route`: a POST that answers what a `shows` file answers, and
 *    nothing more.
 *  - `adds`: giving a place by hand to somebody with no application on the
 *    intake, which asks whether an admin decides about them LAST, inside its
 *    own transaction, after who may, every refusal and every warning's yes,
 *    and answers that only through the refusal that records the showing
 *    first (held below, in order).
 *  - `offers`: an offer to co-facilitate to somebody with no place on the
 *    intake, whose answer gives them one, which asks the same LAST, inside
 *    the decision's transaction, after who may, every refusal and the places
 *    question's yes, and answers that only through the recorded refusal
 *    (held below, in order).
 *
 * A file that reaches the collection and is not an opening, a write, the
 * account deletion or the marker fails, whatever it is listed as.
 */
const FLAG_READERS = new Map([
  ["app/api/admin/members/[uid]/conduct-flag/route.ts", { does: "writes", why: "adds a flag to a member's record; admin-only, answers { ok, id } and records an opening before the one refusal that says the record is full" }],
  ["app/api/admin/members/[uid]/conduct-flag/[entryId]/route.ts", { does: "writes", why: "changes or removes one flag; admin-only, records an opening of the record first, answers { ok, id } and nothing of a flag" }],
  ["app/api/admin/members/[uid]/conduct-flag/open/route.ts", { does: "opens", why: "the one route that reads one person's flags: an admin's opening, recorded first" }],
  ["app/api/admin/flags/open/route.ts", { does: "opens", why: "the Flags page: every flag by kind, recorded as one opening naming everybody on it before it is answered" }],
  ["app/api/admin/flags/choices/route.ts", { does: "other", why: "what a new flag can be about and its day to look again; imports the flags' module for the day and its words, and reads no flag" }],
  ["app/(app)/admin/(admin-only)/flags/page.tsx", { does: "screen", why: "the Flags page, behind the admin-only layout; it reads nothing on the server and draws the list" }],
  ["features/admin/flags/FlagsCard.tsx", { does: "screen", why: "the Flags card on a person's record in the admin area, closed until an admin presses Open" }],
  ["features/admin/flags/FlagForm.tsx", { does: "screen", why: "the admin's form that adds or changes a flag, which sends it to the write routes and reads nothing back" }],
  ["features/admin/flags/FlagsList.tsx", { does: "screen", why: "the Flags page's list, drawn from the route that records its opening" }],
  ["features/admin/flags/flagCalls.ts", { does: "screen", why: "the admin screens' calls to the flag routes, and nothing else" }],
  ["features/admin/flags/flagTones.ts", { does: "screen", why: "the colour of each kind's pill on the admin screens, a table of three words" }],
  ["features/admin/MemberItem.tsx", { does: "screen", why: "draws the Flags card on a person's record in the admin area, behind the admin-only page gate, never on the admin's own" }],
  ["lib/firestore/accountDeletion.ts", { does: "deletes", why: "deleting an account deletes its flags at the uid without reading them, and says nothing of them in its answer" }],
  ["lib/firestore/recordOpenings.ts", { does: "log", why: "the record of openings: who opened whose record, where and when; it writes the rows and reads them back, and never names the collection" }],
  // The marker, where an intake's lead decides on somebody's application (never shown to a reviewer).
  ["lib/firestore/conductFlagMarker.ts", { does: "marker", why: "the marker function: asks who is told first (markerShownAs: a standing lead of the intake alone, never an admin or a reviewer, for whom it reads nothing), then one record read by id through the reader it is handed, and one boolean out, true only for a Deprioritise flag; it records nothing, so only a file that records a showing calls it" }],
  ["lib/applications/intakes/decide/adminFirst.ts", { does: "shows", why: "asks the marker inside a deciding transaction with the caller's role on the intake (a standing lead is asked, an admin never), and builds the refusal that carries it only after recording the showing, throwing when it cannot be recorded" }],
  ["lib/applications/intakes/decide/adminFirstMarkers.ts", { does: "shows", why: "the marker on one sent application and on a lead's Ready to send and Interviews rows, asked only of what the caller may already read and with the caller's role on it (a reviewer and an admin are answered as for nobody flagged), answered only after the showing is recorded naming each person and the caller" }],
  ["lib/applications/intakes/decide/store.ts", { does: "decides", why: "choosing, holding, clearing and Met on an intake's application: asks whether an admin decides it after canDecide and once the application is found sent, inside its transaction, and refuses through the recorded refusal" }],
  ["lib/applications/intakes/decide/sendOne.ts", { does: "decides", why: "sending one decision, and Offer and send now: asks whether an admin decides it after canDecide and once the application is found sent, inside its transaction, and refuses through the recorded refusal" }],
  ["lib/applications/intakes/decide/interview.ts", { does: "decides", why: "inviting to interview or changing one: asks whether an admin decides it after canDecide and once the application is found sent, inside its transaction, and refuses through the recorded refusal" }],
  ["lib/courses/facilitating/applicationDecide.ts", { does: "offers", why: "an offer to co-facilitate to somebody with no place on the intake, whose answer gives them one: asks whether an admin decides about them LAST, inside the decision's transaction, after who may, every refusal and the places question's yes, never for an admin, and refuses through the recorded refusal, as giving a place by hand does" }],
  ["lib/applications/intakes/byHand/add.ts", { does: "adds", why: "giving a place by hand to somebody with no application on the intake: asks whether an admin decides about them LAST, inside the add's transaction, after who may, every refusal and every warning's yes, only for a press that would give the place now and never for an admin, and refuses through the recorded refusal" }],
  ["app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/marker/route.ts", { does: "shows-route", why: "the POST that answers the marker on one application, view-as refused first, through markerOnApplication and nothing beside it" }],
  ["app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/marker/route.ts", { does: "shows-route", why: "the POST that answers which of a lead's own Ready to send rows show the marker, view-as refused first, through markersOnReadyToSend and nothing beside it" }],
  ["features/applications/intakeReview/reviewClient.ts", { does: "screen", why: "the review screens' calls: asks the marker's POST for one application and hands back null or the admins to ask" }],
  ["features/applications/intakeReview/decideClient.ts", { does: "screen", why: "the deciding screens' calls: asks the Ready to send marker's POST and hands back null or the rows and the admins to ask" }],
  ["features/applications/intakeReview/useAdminFirst.ts", { does: "screen", why: "asks the marker once an application's page is drawn, for its lead or a reviewer, and never for an admin" }],
  ["features/applications/intakeReview/OneApplication.tsx", { does: "screen", why: "draws the marker's pill and line on an application for its lead, from the POST's answer alone, which for a reviewer never carries it" }],
  ["features/applications/intakeReview/DecidePanel.tsx", { does: "screen", why: "draws nothing that decides until the marker's answer has come, and the marker in place of every control that decides" }],
  ["features/applications/intakeReview/DecidePanelSlot.tsx", { does: "screen", why: "the decide panel's place, and for an admin alone the Flags card beside the decision, closed until Open, on every application" }],
  ["features/applications/intakeReview/ReadyToSendScreen.tsx", { does: "screen", why: "a lead's Ready to send: nothing that sends or ticks Met on a row until the marker's POST has answered for it, and the rows it names show the pill and have no tick, no send and no Met" }],
  [
    "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts",
    {
      does: "writes",
      why:
        "taking somebody off an intake's course sets an admin's flag about that course in the take-off's own transaction; a flag from anybody else is refused before the person is read, a full record records an opening before its refusal, and the answer is the take-off's own, never anything of a flag",
    },
  ],
  // An admin's flag column beside a course's lists: the kinds, never a reason, each drawing an opening of everybody on it.
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/applications/route.ts", { does: "opens", why: "the Flag column of an intake's All applications: the kinds of the people on the admin's own list, worked out on the server, recorded as one opening naming exactly those answered before it answers" }],
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/people/route.ts", { does: "opens", why: "the Flag column of an intake's People tab: the kinds of the people on the admin's own tab, worked out on the server, recorded as one opening naming exactly those answered before it answers" }],
  ["features/admin/flags/CourseFlags.tsx", { does: "screen", why: "an admin's flag column, its two filters and the strip beside a course's lists, asked only when a screen is handed the course, which a page hands an admin alone" }],
  ["features/applications/intakeReview/AllApplications.tsx", { does: "screen", why: "an intake's All applications, which draws the admins' Flag column, its two filters and the strip only when handed the intake, which the page hands an admin alone" }],
  ["features/applications/people/ProgrammePeople.tsx", { does: "screen", why: "a course's People tab, which draws the admins' Flag column only when handed `flags`, which the page hands an admin alone, on an intake and on a combined form's course once it is over, with the ticks and the bar for next time once over" }],
  // ADDED: an intake's People tab is now the list of everybody on the course, and carries the same column over.
  ["features/applications/people/IntakePeople.tsx", { does: "screen", why: "an intake's People list, which draws the admins' Flag column only when handed `flags`, which the page hands an admin alone, with the ticks and the bar for next time once the course is over, the ticks only on the rows of people with a place" }],
  // "For next time": several people of a finished course flagged at once, each about it.
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts", { does: "writes", why: "flags several people a finished course's People tab lists at once, one transaction each on their own record; admin-only, answers counts alone, and records an opening before counting a record that is full" }],
  ["features/admin/flags/ForNextTime.tsx", { does: "screen", why: "the bar that flags several people of a finished course at once, drawn on the People tab for an admin alone while anybody is ticked; it writes through the several-people route and reads nothing back" }],
  // ADDED (December 2026), with Withdraw the offer on an intake's Offers view.
  ["lib/applications/intakes/decide/withdraw.ts", { does: "decides", why: "withdrawing an offer nobody has answered: asks whether an admin decides it inside its transaction once readChaseFacts has asked who may, the term and that the application is sent, and refuses through the recorded refusal" }],
  ["features/applications/intakeReview/OffersNeedsYou.tsx", { does: "screen", why: "Needs you on the Offers view: each person's dialog asks the marker's POST for one application as it opens, for the lead and never for an admin, and hands the dialog the answer" }],
  ["features/applications/intakeReview/ChaseDialog.tsx", { does: "screen", why: "one person's dialog on the Offers view: no choice until the marker's answer has come, and the marker in place of Withdraw; Remind and Give more time stay" }],
]);
/** The collection's own module: it defines the shape, the writes' rules and the projections, and reads nothing. */
const FLAG_HOME = "lib/firestore/memberConductFlags.ts";
const COLLECTION_NAME = /["'`]memberConductFlags["'`]/;
const NAMES_A_FLAG =
  /\bprojectFlag(?:Record|List)ForAdmin\b|\bFlagsCard\b|\bFlagsList\b|\/conduct-flag\b|\/api\/admin\/flags\b|\bopenConductFlagRecorded\b|\brecordConductFlagsListOpened\b|\bconductFlagOpeningsOf\b|\bconductFlagMarker\b|\bneedsAnAdminFirst\b|\bwaitsForAnAdmin\b|\brefuseForAnAdmin\b|\bWAITS_FOR_AN_ADMIN\b|\bshowMarker\b|\brecordConductFlagMarkerShown\b|\bmarkerOnApplication\b|\bmarkersOnReadyToSend\b|\badminFirstMarkers\b|\buseAdminFirst\b|\bloadAdminFirst\b|\bloadReadyAdminFirst\b|\bprojectFlagMarksForAdmin\b|\bopenCourseMarks\b|\buseApplicationsFlags\b|\busePeopleFlags\b|\bCourseFlags\b/;
/** Where a flag may be reached: the admin area, the account deletion and the two modules of its own. */
const ADMIN_AREA = ["app/api/admin/", "features/admin/", "app/(app)/admin/(admin-only)/"];
const OWN_MODULES = ["lib/firestore/accountDeletion.ts", "lib/firestore/recordOpenings.ts"];
/** The kinds of file the marker adds. */
const MARKER_KINDS = ["marker", "shows", "decides", "shows-route", "adds", "offers"];
/**
 * The marker reaches an intake's lead, and a reviewer's page asks for it, so its files sit outside the admin area: each
 * at exactly one of these paths, never a folder. A screen here is one a lead or a reviewer is drawn.
 */
const MARKER_PLACES = [
  "lib/firestore/conductFlagMarker.ts",
  "lib/applications/intakes/decide/adminFirst.ts",
  "lib/applications/intakes/decide/adminFirstMarkers.ts",
  "lib/applications/intakes/decide/store.ts",
  "lib/applications/intakes/decide/sendOne.ts",
  "lib/applications/intakes/decide/interview.ts",
  "lib/applications/intakes/byHand/add.ts",
  "lib/courses/facilitating/applicationDecide.ts",
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/marker/route.ts",
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/marker/route.ts",
  "features/applications/intakeReview/reviewClient.ts",
  "features/applications/intakeReview/decideClient.ts",
  "features/applications/intakeReview/useAdminFirst.ts",
  "features/applications/intakeReview/OneApplication.tsx",
  "features/applications/intakeReview/DecidePanel.tsx",
  "features/applications/intakeReview/DecidePanelSlot.tsx",
  "features/applications/intakeReview/ReadyToSendScreen.tsx",
  "lib/applications/intakes/decide/withdraw.ts",
  "features/applications/intakeReview/OffersNeedsYou.tsx",
  "features/applications/intakeReview/ChaseDialog.tsx",
];
/**
 * A write outside the admin area, each with why: a route others may call, whose flag is an admin's alone and which
 * refuses one from anybody else before anything about the person is read (held below, in its own code).
 */
const WRITERS_OUTSIDE_THE_ADMIN_AREA = new Map([
  [
    "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts",
    "an intake's lead may take somebody off too, so the route is the course's; only an admin's press may carry a flag, and the lead's is refused with the flags' own sentence first",
  ],
]);
/** The take-off route, whose answers are its own (`{ ok, emails, said }`, the question, or an error), held by their own scan. */
const TAKE_OFF_ROUTE = "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts";

/**
 * An admin's flag column is drawn on two screens that leads see too, so they sit outside the admin area: each at
 * exactly one of these paths, never a folder, and only as a screen. Each draws the column only when its page hands it
 * the course, which a page does for an admin alone (held below, page and screen).
 */
const COLUMN_PLACES = [
  "features/applications/intakeReview/AllApplications.tsx",
  "features/applications/people/ProgrammePeople.tsx",
  // CHANGED ON PURPOSE: an intake's People tab draws the column in its list of everybody, as a screen.
  "features/applications/people/IntakePeople.tsx",
];

/** The trees whose mutating handlers are every one a flag's: each is a write or an opening. */
const FLAG_ROUTE_TREES = ["app/api/admin/flags", "app/api/admin/members/[uid]/conduct-flag"];
/**
 * Every mutating handler that reaches a flag, by file and method, both ways:
 * a write (held to `{ ok, id }`) or an opening (held to recording first,
 * above and in the handlers below).
 */
const FLAG_HANDLERS = new Map([
  ["app/api/admin/members/[uid]/conduct-flag/route.ts#POST", "writes"],
  ["app/api/admin/members/[uid]/conduct-flag/[entryId]/route.ts#PATCH", "writes"],
  ["app/api/admin/members/[uid]/conduct-flag/[entryId]/route.ts#DELETE", "writes"],
  ["app/api/admin/members/[uid]/conduct-flag/open/route.ts#POST", "opens"],
  ["app/api/admin/flags/open/route.ts#POST", "opens"],
  ["app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts#POST", "writes"],
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/applications/route.ts#POST", "opens"],
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/people/route.ts#POST", "opens"],
  ["app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts#POST", "writes"],
]);

/**
 * The writes that answer counts and nothing else, `{ ok: true, added, notAdded }`, in place of `{ ok, id }`: one
 * press that adds a flag to several people has no one id to answer, and may name none of them. A press of theirs
 * that stops part way may say beside its error how many people, from the front of the list as sent, it dealt with
 * first (`{ error, done }`): the one number the screen needs to untick exactly those, so that a second press gives
 * nobody the same flag twice, and nothing about anybody.
 */
const COUNT_ANSWERS = new Set(["app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts#POST"]);

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The import specifiers of a file, with what each import binds: `{ spec, names: [[imported, local]], namespace }`. */
function importsOf(raw) {
  const out = [];
  for (const m of raw.matchAll(/\b(?:import|export)\s+(?:type\s+)?([^;]*?)\s*from\s*["']([^"']+)["']/g)) {
    const clause = m[1];
    const names = [];
    const braces = /\{([\s\S]*?)\}/.exec(clause);
    for (const part of (braces?.[1] ?? "").split(",")) {
      const one = /^\s*(?:type\s+)?([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?\s*$/.exec(part);
      if (one) names.push([one[1], one[2] ?? one[1]]);
    }
    const namespace = /\*\s*as\s+([A-Za-z0-9_$]+)/.exec(clause)?.[1] ?? (/^\s*\*\s*$/.test(clause) ? "*" : null);
    out.push({ spec: m[2], names, namespace });
  }
  for (const m of raw.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push({ spec: m[1], names: [], namespace: "*" });
  return out;
}

/** The names a file exports whose value is the collection's name: `export const NAME = "memberConductFlags"`. */
function exportedCollectionNames(code) {
  return [...code.matchAll(/export\s+const\s+([A-Za-z0-9_$]+)\s*(?::[^=]+)?=\s*["'`]memberConductFlags["'`]/g)].map((m) => m[1]);
}

/**
 * Every file under `src`, read once: its path, its code with comments
 * stripped and strings kept, and what reaches a flag in it.
 */
async function readTree() {
  const { walkSource, resolveImport } = await import("./lib/functionScan.mjs");
  const { stripSource } = await import("./lib/stripSource.mjs");
  const files = new Map();
  for (const full of walkSource(SRC)) {
    const path = full.slice(SRC.length + 1).split("\\").join("/");
    const raw = readFileSync(full, "utf8");
    files.set(path, { full, raw, code: stripSource(raw, { keepStrings: true }) });
  }
  const constants = new Map();
  for (const [path, file] of files) {
    const names = exportedCollectionNames(file.code);
    if (names.length > 0) constants.set(path, names);
  }
  for (const [path, file] of files) {
    const resolved = importsOf(file.code).map((each) => ({ ...each, path: resolveImport(file.full, each.spec, SRC) }));
    const from = (each) => (each.path ? each.path.slice(SRC.length + 1).split("\\").join("/") : null);
    file.importsHome = resolved.some((each) => from(each) === FLAG_HOME);
    file.importsConstant = resolved.some((each) => {
      const names = constants.get(from(each));
      return Boolean(names) && (each.namespace !== null || each.names.some(([imported]) => names.includes(imported)));
    });
    file.namesCollection = COLLECTION_NAME.test(file.code);
    file.reaches = file.namesCollection || file.importsConstant;
    file.found = file.reaches || file.importsHome || NAMES_A_FLAG.test(file.code);
    void path;
  }
  return files;
}

const TREE = await readTree();

test("TREE: every file that reaches a flag is listed with its reason, both ways", () => {
  assert.ok(TREE.size > 1000, `read ${TREE.size} files: the walk reached too little of the tree`);
  const found = [...TREE].filter(([path, file]) => file.found && path !== FLAG_HOME).map(([path]) => path);
  assert.deepEqual(
    found.filter((path) => !FLAG_READERS.has(path)),
    [],
    "These reach a flag and are not listed. Only admins see a flag, its kind or that one exists: a page or a route " +
      "a reviewer, a lead, a facilitator or a member is served must not read one, and the privacy policy says so.",
  );
  assert.deepEqual([...FLAG_READERS.keys()].filter((path) => !found.includes(path)), [], "a listed file no longer reaches a flag");
  for (const [path, { does, why }] of FLAG_READERS) {
    assert.ok(why.length >= 40, `${path}: a reason is missing or too short to be one`);
    // CHANGED ON PURPOSE: an admin's flag column on two screens leads see too admits those two exact paths, as screens.
    assert.ok(
      ADMIN_AREA.some((prefix) => path.startsWith(prefix)) ||
        OWN_MODULES.includes(path) ||
        MARKER_PLACES.includes(path) ||
        WRITERS_OUTSIDE_THE_ADMIN_AREA.has(path) ||
        COLUMN_PLACES.includes(path),
      `${path} is outside the admin area`,
    );
    if (COLUMN_PLACES.includes(path)) assert.equal(does, "screen", `${path} is at a column's place and listed as ${does}`);
    assert.ok(["opens", "writes", "deletes", "log", "screen", "other", ...MARKER_KINDS].includes(does), `${path}: ${does} is not a kind of reader`);
    // A marker kind lives only at a marker place, and a marker place holds only the marker's kinds or a screen.
    if (MARKER_KINDS.includes(does)) assert.ok(MARKER_PLACES.includes(path), `${path} is a ${does} away from the marker's places`);
    if (MARKER_PLACES.includes(path)) assert.ok([...MARKER_KINDS, "screen"].includes(does), `${path} is at a marker place and listed as ${does}`);
  }
  assert.deepEqual(MARKER_PLACES.filter((path) => !FLAG_READERS.has(path)), [], "a marker place is not listed");
  assert.deepEqual(COLUMN_PLACES.filter((path) => !FLAG_READERS.has(path)), [], "a column's place is not listed");
});

test("TREE: whatever reaches the collection is an opening, a write or the account deletion, and nothing else reaches it", () => {
  for (const [path, file] of TREE) {
    if (!file.found || path === FLAG_HOME) continue;
    const { does } = FLAG_READERS.get(path) ?? {};
    if (file.reaches) {
      assert.ok(["opens", "writes", "deletes", "marker"].includes(does), `${path} reaches the collection and is listed as ${does}`);
    } else {
      assert.ok(!["opens", "writes", "deletes", "marker"].includes(does), `${path} is listed as ${does} and no longer reaches the collection`);
    }
    if (does === "opens") assert.match(file.code, /openConductFlagRecorded\(|recordConductFlagsListOpened\(/, `${path} reads a flag without recording an opening`);
    if (does === "deletes") assert.equal(path, "lib/firestore/accountDeletion.ts", "only the account deletion deletes a record without answering");
    if (does === "screen") assert.doesNotMatch(file.code, /firebase\/firestore|firebase-admin|getAdminDb/, `${path} reaches the database`);
    // Reading a stored record into flags is what a reader of the collection does, whatever it calls the collection.
    if (!["opens", "writes", "marker"].includes(does)) assert.doesNotMatch(file.code, /normalizeMemberConductFlag\(/, `${path} reads a stored record and is listed as ${does}`);
    // Only a file that records a showing calls the marker function.
    if (/\bneedsAnAdminFirst\(/.test(file.code) && does !== "marker") assert.equal(does, "shows", `${path} asks the marker and is listed as ${does}`);
  }
  // The flags' own module and the record of openings never name the collection, and the module reads nothing.
  for (const path of [FLAG_HOME, "lib/firestore/recordOpenings.ts"]) {
    assert.equal(TREE.get(path).namesCollection, false, `${path} names the collection`);
    assert.deepEqual(exportedCollectionNames(TREE.get(path).code), [], `${path} exports the collection's name`);
  }
  assert.doesNotMatch(TREE.get(FLAG_HOME).code, /firebase-admin|getAdminDb|server-only/, "the flags' own module reaches the database");
});

// ===========================================================================
// The marker: one boolean, and a showing recorded before every answer that carries it
// ===========================================================================

const MARKER_HOME = "lib/firestore/conductFlagMarker.ts";

test("MARKER: its file reads one record by id, writes nothing, and exports one function", () => {
  const listed = [...FLAG_READERS].filter(([, { does }]) => does === "marker").map(([path]) => path);
  assert.deepEqual(listed, [MARKER_HOME], "one file, and one only, is the marker");
  const code = TREE.get(MARKER_HOME).code;
  assert.deepEqual([...code.matchAll(/\bexport\b[^\n]*/g)].map((m) => m[0]), [
    // CHANGED ON PURPOSE: the caller's role on the intake is handed in, and who is told is asked before anything is read.
    "export async function needsAnAdminFirst(db: Firestore, role: IntakeRole | null, uid: string, tx: Transaction | null = null): Promise<boolean> {",
  ]);
  assert.ok(code.indexOf('if (markerShownAs(role) !== "marker") return false;') > -1, "the marker reads a flag before it asks who is told");
  assert.ok(code.indexOf('if (markerShownAs(role) !== "marker") return false;') < code.indexOf("const ref = db.collection(COLLECTION).doc(uid);"), "the marker reads a flag before it asks who is told");
  assert.match(code, /const ref = db\.collection\(COLLECTION\)\.doc\(uid\);/);
  assert.match(code, /const snap = tx \? await tx\.get\(ref\) : await ref\.get\(\);/);
  assert.doesNotMatch(code, /\.where\(|getAll\(|\.collection\(COLLECTION\)\.get\(|\.(?:set|update|create|delete|commit)\(/, "the marker reads more than one record by id, or writes");
  assert.match(code, /return record\.entries\.some\(\(entry\) => entry\.kind === "deprioritise"\);/);
});

test("MARKER: it answers one boolean, true only for a Deprioritise flag, through the reader it is handed", async () => {
  const { needsAnAdminFirst } = await loadTs(MARKER_HOME);
  const flag = (id, kind) => ({ id, kind, about: OTHER_ABOUT, reason: REASON, setByUid: "zach", setByName: "Zach Levin", setAt: AT, lookAgainOn: "2099-03-17" });
  const records = {
    none: undefined,
    deprioritise: { uid: "amara", entries: [flag("markerflag01", "deprioritise")] },
    among: { uid: "amara", entries: [flag("markerflag01", "prioritise"), flag("markerflag02", "record"), flag("markerflag03", "deprioritise")] },
    prioritise: { uid: "amara", entries: [flag("markerflag01", "prioritise")] },
    record: { uid: "amara", entries: [flag("markerflag01", "record")] },
    earlier: { uid: "amara", flagged: true, reason: OLD_REASON, byUid: "zach", byName: "Zach Levin", at: AT },
    empty: { uid: "amara", entries: [] },
  };
  const expected = { none: false, deprioritise: true, among: true, prioritise: false, record: false, earlier: false, empty: false };
  for (const [name, data] of Object.entries(records)) {
    const asked = [];
    const snap = () => ({ exists: data !== undefined, data: () => structuredClone(data) });
    const db = { collection: (collection) => ({ doc: (id) => ({ path: `${collection}/${id}`, get: async () => (asked.push(["db", `${collection}/${id}`]), snap()) }) }) };
    const tx = { get: async (ref) => (asked.push(["tx", ref.path]), snap()) };
    assert.equal(await needsAnAdminFirst(db, "lead", "amara"), expected[name], name);
    assert.equal(await needsAnAdminFirst(db, "lead", "amara", tx), expected[name], name);
    assert.deepEqual(asked, [["db", "memberConductFlags/amara"], ["tx", "memberConductFlags/amara"]], `${name}: read by id, through the reader handed`);
    // ADDED: an admin, a reviewer and anybody with no role on the intake are told nothing, and nothing is read for them.
    for (const role of ["admin", "reviewer", null]) {
      assert.equal(await needsAnAdminFirst(db, role, "amara"), false, `${name}: ${role}`);
      assert.equal(await needsAnAdminFirst(db, role, "amara", tx), false, `${name}: ${role}`);
    }
    assert.equal(asked.length, 2, `${name}: a flag was read for somebody who is not told`);
  }
});

test("MARKER: every answer that carries it is given only after the showing is recorded, and when it cannot be, none is", () => {
  const code = (path) => TREE.get(path).code;
  // The refusal records first and throws when it cannot; a showing is recorded before the admins it names are read.
  const first = code("lib/applications/intakes/decide/adminFirst.ts");
  const between = (text, from, to) => text.slice(text.indexOf(from), to ? text.indexOf(to) : undefined);
  const waits = between(first, "export async function waitsForAnAdmin", "export async function refuseForAnAdmin");
  // CHANGED ON PURPOSE: the caller's role on the intake is handed to the marker, which asks who is told before it reads.
  assert.match(waits, /if \(roleOnIntake\(actor, access\) === "admin"\) return false;\s*return needsAnAdminFirst\(db, roleOnIntake\(actor, access\), uid, tx\);/, "an admin is asked the marker, the caller's role is not handed to it, or the transaction's reader is not used");
  const refuse = between(first, "export async function refuseForAnAdmin", "export async function showMarker");
  assert.ok(refuse.indexOf('await showMarker(db, actor, [uid], "refused")') > -1, "the refusal records no showing");
  assert.ok(refuse.indexOf('await showMarker(db, actor, [uid], "refused")') < refuse.indexOf("adminFirstRefusal("), "the refusal is worded before its showing is recorded");
  // CHANGED ON PURPOSE: the failure is its own kind of error, so "Send n now" can skip that one row and go on.
  assert.match(refuse, /if \(!shown\) throw new MarkerNotAnswered\(\);/);
  // A refused press is throttled BEFORE anything is recorded, so a throttled one records nothing; the limit is counted
  // for the caller and the person together, so a press about anybody else always takes the ordinary path.
  const throttled = refuse.indexOf("if (!hit.ok) return { ok: false, status: 429, error: TOO_MANY_ATTEMPTS };");
  assert.ok(refuse.indexOf("rateLimit(`intake-admin-first-refused:${actor.uid}:${uid}`, REFUSED_PRESSES, REFUSED_WINDOW_MS)") > -1 && throttled > -1, "a refused press is not throttled for one person at a time");
  assert.equal(first.split("rateLimit(").length - 1, 1, "another limiter answers about the marker");
  assert.ok(throttled < refuse.indexOf("await showMarker("), "a refused press records its showing before it is throttled");
  // The refusal carries the marker, so the screen turns to it.
  assert.match(refuse, /return \{ ok: false, status: 403, error: adminFirstRefusal\(shown\.admins\), marker: \{ admins: shown\.admins \} \};/);
  const show = between(first, "export async function showMarker", "async function adminsNamedFor");
  assert.ok(show.indexOf("await recordConductFlagMarkerShown(") > -1 && show.indexOf("await recordConductFlagMarkerShown(") < show.indexOf("adminsNamedFor("));
  assert.match(show, /if \(!recorded\) return null;/);
  // The admins that cannot be read answer nothing of the marker either: the refusal is not given, the row is skipped.
  assert.match(show, /try \{\s*return \{ admins: await adminsNamedFor\(db, viewer, subjectUids\) \};\s*\} catch \(err\) \{[^}]*return null;\s*\}/);
  // On a screen: what the caller may read first, never an admin, then the marker, then the showing, then the answer.
  const markers = code("lib/applications/intakes/decide/adminFirstMarkers.ts");
  for (const [name, read, where, sent] of [
    // One application: only a SENT one carries it (a draft the lead may open answers as for nobody flagged).
    ["markerOnApplication", "await readIntakeApplication(db, user, termId, intakeId, uid)", '"application"', "if (read.value.application.sent !== true) return { ok: true, value: { marker: null } };"],
    // The page's own rows, which `readReadyToSend` lists only for sent applications the caller may decide.
    ["markersOnReadyToSend", "await readReadyToSend(db, user, termId, intakeId)", '"ready-to-send"', "[...view.value.ready, ...view.value.interviews]"],
  ]) {
    const fn = between(markers, `export async function ${name}(`);
    // CHANGED ON PURPOSE: no admin step of its own; the caller's role goes to the marker, which answers an admin and a reviewer false.
    const steps = [read, sent, `needsAnAdminFirst(db, ${name === "markerOnApplication" ? "read" : "view"}.value.role, `, `await showMarker(db, user, `, "if (!shown) return NOT_SHOWN;", "marker: { "].map((step) => [step, fn.indexOf(step)]);
    for (const [step, at] of steps) assert.ok(at > -1, `${name} no longer does ${step}`);
    for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i - 1][1] < steps[i][1], `${name} does ${steps[i][0]} before ${steps[i - 1][0]}`);
    assert.ok(fn.includes(where), `${name} records the wrong place`);
  }
  assert.equal(markers.split("marker: { ").length - 1, 2, "an answer carries the marker outside the two recorded ones");
  // A deciding writer asks inside its transaction, after who may, after the term's own refusal and after the
  // application is found to be there and sent, before any write, and answers through the refusal. So an id with no
  // sent application of this intake (none, another intake's, a draft, one kept back) answers as for nobody flagged.
  // ADDED (December 2026): a writer whose transaction begins with a shared reader asks those three there, in that
  // order, and asks the marker only once that reader has answered; the reader itself never asks it and writes nothing.
  const ASKED_FIRST_IN = new Map([
    [
      "lib/applications/intakes/decide/withdraw.ts",
      { file: "lib/applications/intakes/decide/chaseFacts.ts", reads: "const read = await readChaseFacts(db, tx, actor, termId, intakeId, uid);", answered: "if (!read.ok) return read;" },
    ],
  ]);
  for (const [path, { does }] of FLAG_READERS) {
    if (does !== "decides") continue;
    const writer = code(path);
    const shared = ASKED_FIRST_IN.get(path);
    const checks = shared ? code(shared.file) : writer;
    const tx = writer.indexOf("runTransaction(");
    const may = checks.indexOf("if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);");
    const closed = checks.indexOf("if (closed) return refuse(409, closed);");
    const sent = checks.search(/if \(!(?:facts\.)?app \|\| !isReviewable\((?:facts\.)?app\)\) return refuse\(409, NOT_SENT_APPLICATION\);/);
    const asks = writer.indexOf("if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;");
    const answers = writer.indexOf("if (result === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);");
    if (shared) {
      // Who may, the term's own refusal and the sent check, in that order, in the shared reader; the writer reads it
      // inside its transaction and asks the marker only after it has answered.
      const reads = writer.indexOf(shared.reads);
      const answered = writer.indexOf(shared.answered);
      assert.ok(tx > -1 && reads > tx && answered > reads && asks > answered && answers > asks, `${path}: the marker is not asked inside the transaction after ${shared.file} has answered, or not answered through the refusal`);
      assert.ok(may > -1 && closed > may && sent > closed, `${shared.file}: who may, the term's own refusal and the sent check are not asked in that order`);
      assert.doesNotMatch(checks, /\bwaitsForAnAdmin\(|\bneedsAnAdminFirst\(|\btx\.(?:set|update|create|delete)\(/, `${shared.file} asks the marker or writes`);
      assert.doesNotMatch(writer.slice(0, answered), /\bwaitsForAnAdmin\(|\bneedsAnAdminFirst\(/, `${path} asks the marker before the application is known to be sent`);
    } else {
      assert.ok(tx > -1 && may > tx && asks > may && answers > asks, `${path}: the marker is not asked inside the transaction after who may, or not answered through the refusal`);
      assert.ok(closed > may && sent > closed && asks > sent, `${path}: the marker is asked before the application is known to be there and sent`);
      assert.doesNotMatch(writer.slice(0, sent), /\bwaitsForAnAdmin\(|\bneedsAnAdminFirst\(/, `${path} asks the marker before the application is known to be sent`);
    }
    assert.equal(writer.split("waitsForAnAdmin(").length - 1, 1, `${path} asks the marker in more than one place`);
    assert.doesNotMatch(writer.slice(tx, asks), /\btx\.(?:set|update|create|delete)\(/, `${path} writes before it asks whether an admin decides it`);
    assert.equal(writer.split("WAITS_FOR_AN_ADMIN").length - 1, 3, `${path} returns or answers the waiting refusal somewhere else`);
    assert.doesNotMatch(writer, /adminFirstWords|adminFirstRefusal\(|needsAnAdminFirst\(|recordConductFlagMarkerShown\(/, `${path} words or records the marker itself`);
  }
  // A place given by hand asks LAST: inside its transaction, after who may, every refusal and every warning's yes, and
  // before any write; so a press refused or asked anything else is answered as for anybody, and records nothing.
  for (const [path, { does }] of FLAG_READERS) {
    if (does !== "adds") continue;
    const writer = code(path);
    const tx = writer.indexOf("runTransaction(");
    const may = writer.indexOf("if (!again) return refuse(404, W.NOT_FOUND);");
    const question = writer.indexOf("if (unseen.length > 0) return");
    const asks = writer.indexOf("if (await waitsForAnAdmin(db, tx, actor, access, uid)) return WAITS_FOR_AN_ADMIN;");
    const firstWrite = tx + writer.slice(tx).search(/\b(?:approveWaiting|tx\.(?:set|update|create|delete))\(/);
    assert.ok(tx > -1 && may > tx && question > may && asks > question && firstWrite > asks, `${path}: the marker is not asked last, inside the transaction, before any write`);
    assert.equal(writer.slice(tx, asks).search(/\btx\.(?:set|update|create|delete)\(/), -1, `${path} writes before it asks`);
    assert.equal(writer.split("waitsForAnAdmin(").length - 1, 1, `${path} asks the marker in more than one place`);
    assert.ok(writer.includes("if (outcome === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);"), `${path} does not answer through the recorded refusal`);
    assert.doesNotMatch(writer, /adminFirstWords|adminFirstRefusal\(|needsAnAdminFirst\(|recordConductFlagMarkerShown\(/, `${path} words or records the marker itself`);
  }
  // An offer to co-facilitate asks LAST, for somebody with no place: inside the decision's transaction, after who may,
  // every refusal and the places question's yes, and before any write.
  for (const [path, { does }] of FLAG_READERS) {
    if (does !== "offers") continue;
    const writer = code(path);
    const start = writer.indexOf("export async function decideFacilitatorApplication(");
    const tx = writer.indexOf("runTransaction(", start);
    const may = writer.indexOf("if (!again || !decides(again.role) || again.runId !== gate.runId) return refuse(404, D.NOT_FOUND);", tx);
    const question = writer.indexOf("if (offer?.question && !input.anyway) return", tx);
    const asks = writer.indexOf("waitsForAnAdmin(db, tx, actor, intakeAccessOf(termId, intakeId, again.entry), uid)", tx);
    const firstWrite = tx + writer.slice(tx).search(/\b(?:writeStandingIn|tx\.(?:set|update|create|delete))\(/);
    assert.ok(start > -1 && tx > start && may > tx && question > may && asks > question && firstWrite > asks, `${path}: the marker is not asked last, inside the transaction, before any write`);
    assert.equal(writer.split("waitsForAnAdmin(").length - 1, 1, `${path} asks the marker in more than one place`);
    assert.ok(writer.includes("if (planned === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);"), `${path} does not answer through the recorded refusal`);
    assert.doesNotMatch(writer, /adminFirstWords|adminFirstRefusal\(|needsAnAdminFirst\(|recordConductFlagMarkerShown\(/, `${path} words or records the marker itself`);
  }
  // A route answers what its function answers, and nothing beside it; the view-as guard first; no GET.
  for (const [path, { does }] of FLAG_READERS) {
    if (does !== "shows-route") continue;
    const route = code(path);
    assert.doesNotMatch(route, /export (async )?function GET/);
    assert.ok(route.indexOf("assertNotImpersonating()") > -1 && route.indexOf("assertNotImpersonating()") < route.indexOf("getCurrentUser()"));
    const answers = [...route.matchAll(/NextResponse\.json\((\{[^}]*\})/g)].map((m) => m[1]);
    assert.deepEqual(answers, ["{ error: found.error }", "{ marker: found.value.marker }"], `${path} answers more than the marker`);
    assert.match(route, /const found = await markers?On(?:Application|ReadyToSend)\(db, user, roundId, programmeId(?:, uid)?\);/);
  }
});

test("MARKER: the combined form's review and decisions never ask it, and no other file does", () => {
  for (const [path, file] of TREE) {
    if (!file.found) continue;
    for (const tree of ["lib/applications/review/", "features/applications/review/", "lib/applications/decide/", "app/api/admissions/rounds/"]) {
      assert.ok(!path.startsWith(tree), `${path}: the combined form's review reaches a flag or the marker`);
    }
  }
  const callers = [...TREE].filter(([, file]) => /\b(?:needsAnAdminFirst|waitsForAnAdmin|refuseForAnAdmin|showMarker)\(/.test(file.code)).map(([path]) => path).sort();
  assert.deepEqual(callers, [
    "lib/applications/intakes/byHand/add.ts",
    "lib/applications/intakes/decide/adminFirst.ts",
    "lib/applications/intakes/decide/adminFirstMarkers.ts",
    "lib/applications/intakes/decide/interview.ts",
    "lib/applications/intakes/decide/sendOne.ts",
    "lib/applications/intakes/decide/store.ts",
    "lib/applications/intakes/decide/withdraw.ts",
    "lib/courses/facilitating/applicationDecide.ts",
    "lib/firestore/conductFlagMarker.ts",
  ]);
});

// ===========================================================================
// An admin's flag column beside a course's lists: one opening naming those answered, recorded before the answer
// ===========================================================================

test("COLUMN: each list route works its list out on the server, reads those people's flags, records them, then answers", () => {
  const routes = [
    ["applications", "await applicationsFlagList(db, actor, roundId, programmeId)", 'where: "applications"', "projectFlagMarksForAdmin(people, true)"],
    ["people", "await peopleFlagList(db, actor, roundId, programmeId)", 'where: "people"', "projectFlagMarksForAdmin(people, false)"],
  ];
  for (const [list, read, where, project] of routes) {
    const path = `app/api/admin/flags/courses/[roundId]/[programmeId]/${list}/route.ts`;
    const code = TREE.get(path).code;
    const steps = [
      "assertNotImpersonating()",
      "await getCurrentUser()",
      'actor.role !== "admin"',
      "isAddressableId(roundId)",
      "throttleStaffRead(actor.uid)",
      "getAdminDb()",
      read,
      "db.collection(COLLECTION).doc(",
      "db.getAll(",
      project,
      "await recordConductFlagsListOpened(db, {",
      "if (!recorded) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });",
      "{ marks",
    ].map((step) => [step, code.indexOf(step)]);
    for (const [step, at] of steps) assert.ok(at > -1, `${list}: the route no longer does ${step}`);
    for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i - 1][1] < steps[i][1], `${list}: the route does ${steps[i][0]} before ${steps[i - 1][0]}`);
    assert.ok(code.includes(where), `${list}: the opening is recorded as somewhere else`);
    // The people named are exactly those answered a kind, and the request's own body is never read.
    assert.match(code, /subjectUids: marks\.map\(\(mark\) => mark\.uid\),/);
    assert.doesNotMatch(code, /req\.(?:json|text|formData)\(/, `${list}: the route reads ids from the request`);
    assert.doesNotMatch(code, /export (async )?function GET/);
  }
  const answers = (list) => [...TREE.get(`app/api/admin/flags/courses/[roundId]/[programmeId]/${list}/route.ts`).code.matchAll(/NextResponse\.json\(\s*(\{[^}]*\})/g)].map((m) => m[1].replace(/\s+/g, " "));
  assert.deepEqual(answers("applications").filter((answer) => !answer.includes("error")), ["{ marks, notOffered: notOfferedAmong(list.rows, prioritised) }"]);
  assert.deepEqual(answers("people").filter((answer) => !answer.includes("error")), ["{ marks }"]);
});

test("COLUMN: a screen leads see draws the column only when its page hands it the course, which a page does for an admin alone", () => {
  const code = (path) => TREE.get(path).code;
  // The hooks ask nothing without the course.
  const hooks = code("features/admin/flags/CourseFlags.tsx");
  // CHANGED ON PURPOSE: each asking takes its turn first, so an older answer is dropped, and the first waits for the list.
  assert.match(hooks, /if \(!roundId \|\| !programmeId\) return;\s*const turn = \+\+turns\.current;\s*try \{\s*const answer = await openCourseMarks\(roundId, programmeId, list\);/);
  assert.match(hooks, /if \(drawn\.current \|\| !roundId \|\| !programmeId \|\| !listDrawn\) return;/);
  assert.match(hooks, /const redraw = useCallback\(async \(\) => \{\s*if \(!roundId \|\| !programmeId\) return;/);
  // All applications: handed `flags` by its screen for an admin alone, from the page for an admin alone.
  const all = code("features/applications/intakeReview/AllApplications.tsx");
  assert.match(all, /const adminFlags = useApplicationsFlags\(flags \?\? null, view !== null\);/);
  for (const drawn of ["<NotOfferedStrip", "<FlagFilters", "<FlagsProblem", "<FlagColumnHeading", "<FlagMarkCell", "{FLAG_LIST_FOOT}"]) {
    const at = all.indexOf(drawn);
    assert.ok(at > -1, `All applications no longer draws ${drawn}`);
    assert.match(all.slice(Math.max(0, at - 160), at), /\bflags\b(?: &&| \?|\s*\?)/, `All applications draws ${drawn} without asking whether it was handed the intake`);
  }
  assert.match(code("features/applications/intakeReview/IntakeReviewScreen.tsx"), /flags=\{role === "admin" \? flags : undefined\}/);
  const reviewPage = readFileSync(join(SRC, "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "review", "page.tsx"), "utf8");
  assert.match(reviewPage, /const adminFlags = role === "admin" \? \{ flags: \{ roundId, programmeId \} \} : \{\};/);
  // People: handed `flags` by the page for an admin alone, and only where the column is drawn.
  const people = code("features/applications/people/ProgrammePeople.tsx");
  assert.match(people, /const adminFlags = usePeopleFlags\(flags \? \{ roundId: view\.roundId, programmeId: view\.programmeId \} : null\);/);
  for (const drawn of ["<FlagsProblem", "<FlagColumnHeading", "<FlagMarkCell"]) {
    const at = people.indexOf(drawn);
    assert.ok(at > -1, `People no longer draws ${drawn}`);
    assert.match(people.slice(Math.max(0, at - 700), at), /\{flags (?:&&|\?)/, `People draws ${drawn} without asking whether it was handed the column`);
  }
  // An intake's People list: the same column, asked and drawn the same way, only where it was handed.
  const list = code("features/applications/people/IntakePeople.tsx");
  assert.match(list, /const adminFlags = usePeopleFlags\(flags \? \{ roundId: view\.roundId, programmeId: view\.programmeId \} : null\);/);
  for (const drawn of ["<FlagsProblem", "<FlagColumnHeading", "<FlagMarkCell"]) {
    const at = list.indexOf(drawn);
    assert.ok(at > -1, `The intake's People list no longer draws ${drawn}`);
    assert.match(list.slice(Math.max(0, at - 700), at), /\{flags (?:&&|\?)/, `The intake's People list draws ${drawn} without asking whether it was handed the column`);
  }
  for (const drawn of ['type="checkbox"', "<ForNextTimeBar"]) {
    const at = list.indexOf(drawn);
    assert.ok(at > -1, `The intake's People list no longer draws ${drawn}`);
    assert.match(list.slice(Math.max(0, at - 400), at), /\{flags && forNextTime (?:&&|\?)/, `The intake's People list draws ${drawn} without asking whether the course is over`);
  }
  const peoplePage = readFileSync(join(SRC, "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "people", "page.tsx"), "utf8");
  assert.match(peoplePage, /const column = view\.viewer === "admin" \? await peopleFlagColumn\(db, user, roundId, programmeId\) : null;/);
  assert.match(peoplePage, /const adminFlags = column \? \{ flags: \{ forNextTime: column\.forNextTime, self: user\.uid \} \} : \{\};/);
  // The ticks and the bar: only where the column is drawn, and only once the course is over.
  for (const drawn of ['type="checkbox"', "<ForNextTimeBar"]) {
    const at = people.indexOf(drawn);
    assert.ok(at > -1, `People no longer draws ${drawn}`);
    assert.match(people.slice(Math.max(0, at - 400), at), /\{flags && forNextTime (?:&&|\?)/, `People draws ${drawn} without asking whether the course is over`);
  }
});

test("FOR NEXT TIME: several at once is worked out from the tab's own list, one transaction a person, counted and never named", () => {
  const code = TREE.get("app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts").code;
  const steps = [
    "assertNotImpersonating()",
    "await getCurrentUser()",
    'actor.role !== "admin"',
    "isAddressableId(roundId)",
    "getAdminDb()",
    // CHANGED ON PURPOSE: the limit on presses is asked before the course or its tab is read.
    "rateLimit(`admin-flags-several:${actor.uid}`, PRESSES, WINDOW_MS)",
    "let done = 0;",
    "await peopleFlagList(db, actor, roundId, programmeId, now)",
    "if (!list || !list.column.forNextTime) return NextResponse.json({ error: \"Not found\" }, { status: 404 });",
    "await req.json()",
    "chosenOf(body.uids)",
    "if (uids.includes(actor.uid)) return NextResponse.json({ error: OWN_ACCOUNT }, { status: 400 });",
    'about: { kind: "course", ...list.course }',
    "for (const uid of uids) {",
    "if (!listed.has(uid)) {",
    "db.runTransaction(",
    "tx.getAll(db.collection(\"users\").doc(uid), ref)",
    "if (!member.exists) return",
    "addFlagEntry(",
    "tx.set(ref, storedFlagDoc(uid, next.entries, now));",
    'if (outcome === "full") {',
    "await openConductFlagRecorded(",
    "return NextResponse.json({ error: STOPPED, done }, { status: 500 });",
    "return NextResponse.json({ ok: true, added, notAdded });",
  ].map((step) => [step, code.indexOf(step)]);
  for (const [step, at] of steps) assert.ok(at > -1, `the route no longer does ${step}`);
  for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i - 1][1] < steps[i][1], `the route does ${steps[i][0]} before ${steps[i - 1][0]}`);
  // One limiter, keyed by the caller alone; fifty the most, the bar's own; the course's people from the tab, never the body.
  assert.equal(code.split("rateLimit(").length - 1, 1);
  assert.match(code, /value\.length > SEVERAL_MOST\)/);
  assert.match(code, /import \{ CHOOSE_PEOPLE, SEVERAL_MOST \} from "@\/features\/admin\/flags\/courseFlagWords";/);
  assert.match(code, /const listed = new Set\(list\.uids\);/);
  assert.match(code, /subjectUid: uid, where: "record" \}/);
  // Each person is counted as dealt with once, after they are, and both ways a press stops answer from that count:
  // the failure alone when it is nought, and beside it how many when it is not.
  assert.equal(code.split("done += 1;").length - 1, 2);
  assert.equal(code.split("if (done === 0) return NextResponse.json({ error: NOT_SAVED }, { status: 500 });").length - 1, 2);
  assert.equal(code.split("return NextResponse.json({ error: STOPPED, done }, { status: 500 });").length - 1, 2);
  // `done` holds the count and nothing else: set once to nought, and only ever raised by one person dealt with; no
  // other value under that name.
  assert.deepEqual(
    [...code.matchAll(/\bdone\s*(?:[-+*/]?=)(?!=)[^;]*;/g)].map((m) => m[0]),
    ["done = 0;", "done += 1;", "done += 1;"],
    "the route writes something to `done` other than its count",
  );
  // And it reaches an answer only beside the stop's own error: every answer that names `done` is the stop answer.
  const answersWithDone = [...code.matchAll(/NextResponse\.json\(\s*\{[^}]*\bdone\b[^}]*\}/g)].map((m) => m[0].replace(/\s+/g, " "));
  assert.deepEqual(answersWithDone, ["NextResponse.json({ error: STOPPED, done }", "NextResponse.json({ error: STOPPED, done }"], "`done` is answered beside another error");
});

/** The mutating handlers a route file exports, in every form Next accepts, and the forms the scan cannot read. */
function mutatingHandlersOf(raw) {
  const sf = tsc.createSourceFile("route.ts", raw, tsc.ScriptTarget.Latest, true, tsc.ScriptKind.TS);
  const isFn = (node) => node && (tsc.isArrowFunction(node) || tsc.isFunctionExpression(node));
  const locals = new Map();
  for (const st of sf.statements) {
    if (tsc.isFunctionDeclaration(st) && st.name) locals.set(st.name.text, st);
    if (tsc.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) if (tsc.isIdentifier(d.name) && isFn(d.initializer)) locals.set(d.name.text, d.initializer);
    }
  }
  const exported = (st) => (tsc.getModifiers?.(st) ?? st.modifiers ?? []).some((m) => m.kind === tsc.SyntaxKind.ExportKeyword);
  const handlers = [];
  const unreadable = [];
  for (const st of sf.statements) {
    if (tsc.isFunctionDeclaration(st) && st.name && exported(st) && MUTATING.has(st.name.text)) handlers.push({ method: st.name.text, node: st });
    if (tsc.isVariableStatement(st) && exported(st)) {
      for (const d of st.declarationList.declarations) {
        if (!tsc.isIdentifier(d.name) || !MUTATING.has(d.name.text)) continue;
        if (isFn(d.initializer)) handlers.push({ method: d.name.text, node: d.initializer });
        else unreadable.push(d.name.text);
      }
    }
    if (tsc.isExportDeclaration(st)) {
      if (!st.exportClause) {
        unreadable.push("export *");
        continue;
      }
      if (!tsc.isNamedExports(st.exportClause)) continue;
      for (const el of st.exportClause.elements) {
        const name = el.name.text;
        if (!MUTATING.has(name)) continue;
        const local = (el.propertyName ?? el.name).text;
        const node = st.moduleSpecifier ? null : locals.get(local);
        if (node) handlers.push({ method: name, node });
        else unreadable.push(name);
      }
    }
  }
  return { sf, handlers, unreadable };
}

/** The values a function returns itself: its own return statements, or a concise arrow's body. Nested functions are theirs. */
function ownReturns(fn) {
  if (fn.body && !tsc.isBlock(fn.body)) return [fn.body];
  const out = [];
  const visit = (node) => {
    if (node !== fn && tsc.isFunctionLike(node)) return;
    if (tsc.isReturnStatement(node) && node.expression) out.push(node.expression);
    tsc.forEachChild(node, visit);
  };
  if (fn.body) tsc.forEachChild(fn.body, visit);
  return out;
}

/**
 * Why an answer a write builds says more than `{ ok, id }` or an error, or null when it says no more. `counts`: the
 * write is one of `COUNT_ANSWERS`, which answers `{ ok: true, added, notAdded }` in place of `{ ok, id }`, and, for a
 * press that stopped part way, a fixed error with `done` beside it.
 */
function answerProblem(call, sf, counts = false) {
  const [first] = call.arguments;
  if (!first || !tsc.isObjectLiteralExpression(first)) return `answers ${first ? first.getText(sf) : "nothing"}, not an object written out`;
  const props = first.properties.map((p) => (tsc.isPropertyAssignment(p) || tsc.isShorthandPropertyAssignment(p) ? p.name.getText(sf) : `...${p.getText(sf)}`));
  // What a property holds: its value, or for `{ id }` the name itself.
  const value = (name) => {
    const prop = first.properties.find((p) => p.name?.getText(sf) === name);
    return prop && tsc.isShorthandPropertyAssignment(prop) ? { initializer: prop.name } : prop;
  };
  if (props.length === 1 && props[0] === "error") {
    const init = value("error").initializer;
    const ok =
      init &&
      (tsc.isStringLiteral(init) ||
        tsc.isNoSubstitutionTemplateLiteral(init) ||
        (tsc.isIdentifier(init) && /^[A-Z][A-Z0-9_]*$/.test(init.text)) ||
        (tsc.isPropertyAccessExpression(init) && init.name.text === "error"));
    return ok ? null : `an error that carries ${init ? init.getText(sf) : "something it names"}`;
  }
  if (props.length === 2 && props.includes("ok") && props.includes("id")) {
    const okInit = value("ok").initializer;
    const idInit = value("id").initializer;
    const okTrue = okInit && okInit.kind === tsc.SyntaxKind.TrueKeyword;
    const idPlain = idInit && (tsc.isIdentifier(idInit) || tsc.isPropertyAccessExpression(idInit));
    return okTrue && idPlain ? null : `{ ok, id } built from ${first.getText(sf)}`;
  }
  if (counts && props.length === 3 && ["ok", "added", "notAdded"].every((key) => props.includes(key))) {
    const okTrue = value("ok").initializer?.kind === tsc.SyntaxKind.TrueKeyword;
    const plain = ["added", "notAdded"].every((key) => {
      const init = value(key).initializer;
      return Boolean(init) && tsc.isIdentifier(init);
    });
    return okTrue && plain ? null : `{ ok, added, notAdded } built from ${first.getText(sf)}`;
  }
  // A count write's press that stopped part way: a fixed error and, beside it, how many people from the front of the
  // list as sent it dealt with, written as `done` and nothing else. The screen unticks exactly those, so a second press
  // doubles nobody's flag; the number says nothing about anybody.
  if (counts && props.length === 2 && props.includes("error") && props.includes("done")) {
    const init = value("error").initializer;
    const fixed = Boolean(init) && (tsc.isStringLiteral(init) || (tsc.isIdentifier(init) && /^[A-Z][A-Z0-9_]*$/.test(init.text)));
    const done = first.properties.find((p) => p.name?.getText(sf) === "done");
    return fixed && done && tsc.isShorthandPropertyAssignment(done) ? null : `a press stopped part way, answered ${first.getText(sf)}`;
  }
  return `answers ${first.getText(sf)}`;
}

/**
 * Why an answer the take-off route builds says more than its own: an error (a sentence, a constant, or what a
 * refusal or a parse said, with at most the count of emails beside a 409 about it), `{ ok, emails, said }` with a
 * count and a sentence, or the question (`{ ok, preview }`, today's keys and an intake's words). Or null. Its press
 * may set an admin's flag; none of its answers carries anything of one.
 */
function takeOffAnswerProblem(call, sf) {
  const [first] = call.arguments;
  if (!first || !tsc.isObjectLiteralExpression(first)) return `answers ${first ? first.getText(sf) : "nothing"}, not an object written out`;
  const names = first.properties.map((p) => (tsc.isSpreadAssignment(p) ? `...${p.expression.getText(sf)}` : p.name?.getText(sf)));
  const valueOf = (name) => {
    const prop = first.properties.find((p) => !tsc.isSpreadAssignment(p) && p.name?.getText(sf) === name);
    return prop && tsc.isShorthandPropertyAssignment(prop) ? prop.name : prop?.initializer;
  };
  const constant = (text) => /^[A-Z][A-Z0-9_]*$/.test(text);
  const plainError = (init) =>
    Boolean(init) &&
    (tsc.isStringLiteral(init) ||
      tsc.isNoSubstitutionTemplateLiteral(init) ||
      (tsc.isIdentifier(init) && constant(init.text)) ||
      (tsc.isPropertyAccessExpression(init) && (constant(init.expression.getText(sf)) || ["error", "message", "refusal"].includes(init.name.text))));
  const SAYS_A_FLAG = /flag|entries|normalizeMemberConductFlag|record\b/i;
  if (names[0] === "error") {
    if (!plainError(valueOf("error"))) return `an error that carries ${valueOf("error")?.getText(sf) ?? "something it names"}`;
    const rest = names.slice(1);
    if (rest.length === 0 || (rest.length === 1 && rest[0] === "...(err.emails !== null ? { emails: err.emails } : {})")) return null;
    return `an error with ${rest.join(", ")} beside it`;
  }
  if (names.length === 3 && ["ok", "emails", "said"].every((name) => names.includes(name))) {
    if (valueOf("ok")?.kind !== tsc.SyntaxKind.TrueKeyword) return `{ ok, emails, said } with ok ${valueOf("ok")?.getText(sf)}`;
    const emails = valueOf("emails");
    const counted =
      (tsc.isIdentifier(emails) && emails.text === "emails") ||
      (tsc.isObjectLiteralExpression(emails) && emails.properties.every((p) => tsc.isPropertyAssignment(p) && tsc.isNumericLiteral(p.initializer)));
    if (!counted) return `emails built from ${emails?.getText(sf)}`;
    if (SAYS_A_FLAG.test(valueOf("said")?.getText(sf) ?? "")) return `said built from ${valueOf("said")?.getText(sf)}`;
    return null;
  }
  if (names.length === 2 && names.includes("ok") && names.includes("preview")) {
    const preview = valueOf("preview");
    if (!preview || !tsc.isObjectLiteralExpression(preview)) return `a question built from ${preview?.getText(sf)}`;
    const ALLOWED = ["emails", "visits", "sheet", "limit", "...(body.closeRow ? { closesRow: ROW_CLOSES_TOO } : {})", "...(question ? { intake: question } : {})"];
    const keys = preview.properties.map((p) => (tsc.isSpreadAssignment(p) ? `...${p.expression.getText(sf)}` : p.name?.getText(sf)));
    const stray = keys.filter((key) => !ALLOWED.includes(key));
    if (stray.length > 0) return `a question that also says ${stray.join(", ")}`;
    if (SAYS_A_FLAG.test(preview.getText(sf))) return `a question built from ${preview.getText(sf).slice(0, 80)}`;
    return null;
  }
  return `answers ${first.getText(sf)}`;
}

/**
 * Every problem with what one write route answers: any answer built in the file, and anything a write handler returns.
 * `how` is the scan for one answer: a function is a scan of its own (the take-off's), `true` is the usual scan
 * for a write listed in `COUNT_ANSWERS`, and anything else is the usual scan.
 */
function writeAnswerProblems(raw, methods, how = answerProblem) {
  const problemOf = typeof how === "function" ? how : (node, file) => answerProblem(node, file, how === true);
  const { sf, handlers, unreadable } = mutatingHandlersOf(raw);
  const problems = unreadable.map((name) => `${name} is exported in a form this scan cannot read`);
  const visit = (node) => {
    if (tsc.isCallExpression(node) && /^(?:Next)?Response\.json$/.test(node.expression.getText(sf))) {
      const why = problemOf(node, sf);
      if (why) problems.push(why);
    }
    if (tsc.isNewExpression(node) && /^(?:Next)?Response$/.test(node.expression.getText(sf))) problems.push(`builds ${node.getText(sf).slice(0, 60)}`);
    tsc.forEachChild(node, visit);
  };
  visit(sf);
  for (const { method, node } of handlers) {
    if (!methods.includes(method)) continue;
    const blocked = new Set();
    const findBlocked = (n) => {
      if (tsc.isVariableDeclaration(n) && tsc.isIdentifier(n.name) && n.initializer && /assertNotImpersonating\(\)/.test(n.initializer.getText(sf))) blocked.add(n.name.text);
      tsc.forEachChild(n, findBlocked);
    };
    findBlocked(node);
    for (const returned of ownReturns(node)) {
      const text = returned.getText(sf);
      if (tsc.isCallExpression(returned) && /^NextResponse\.json$/.test(returned.expression.getText(sf))) continue;
      if (tsc.isIdentifier(returned) && blocked.has(returned.text)) continue;
      if (tsc.isPropertyAccessExpression(returned) && returned.name.text === "error" && tsc.isIdentifier(returned.expression)) continue;
      problems.push(`${method} returns ${text.slice(0, 80)}`);
    }
  }
  return problems;
}

test("WRITES: the scan finds a handler in every export form and catches an answer that says more", () => {
  const forms = [
    "export async function POST() { return NextResponse.json({ ok: true, id }); }",
    "export const PATCH = async () => NextResponse.json({ ok: true, id: entry.id });",
    "async function remove() { return NextResponse.json({ error: NO_FLAG }, { status: 404 }); }\nexport { remove as DELETE };",
    "export function PUT() { const blocked = await assertNotImpersonating(); if (blocked) return blocked; return found.error; }",
  ];
  assert.deepEqual(forms.map((source) => mutatingHandlersOf(source).handlers.map((h) => h.method)), [["POST"], ["PATCH"], ["DELETE"], ["PUT"]]);
  for (const source of forms) assert.deepEqual(writeAnswerProblems(source, ["POST", "PUT", "PATCH", "DELETE"]), [], source);
  assert.deepEqual(mutatingHandlersOf('export { POST } from "./elsewhere";').unreadable, ["POST"]);
  assert.deepEqual(mutatingHandlersOf('export * from "./elsewhere";').unreadable, ["export *"]);
  for (const source of [
    "export async function POST() { return NextResponse.json({ ok: true, id, kind: entry.kind }); }",
    "export async function POST() { return NextResponse.json(projectFlagRecordForAdmin(entries)); }",
    "export async function POST() { return NextResponse.json({ ok: true, ...entry }); }",
    "export async function POST() { return NextResponse.json({ error: entry.reason }); }",
    "export const DELETE = async () => answerWith(entry);",
    "export async function PATCH() { return new Response(JSON.stringify(entry)); }",
  ]) {
    assert.notDeepEqual(writeAnswerProblems(source, ["POST", "PATCH", "DELETE"]), [], `the scan let through: ${source}`);
  }
  // A count answer passes only for a write listed as one, and says nothing more even then.
  const counted = "export async function POST() { return NextResponse.json({ ok: true, added, notAdded }); }";
  assert.deepEqual(writeAnswerProblems(counted, ["POST"], true), []);
  assert.notDeepEqual(writeAnswerProblems(counted, ["POST"]), [], "a count answer passes for a write not listed as one");
  for (const source of [
    "export async function POST() { return NextResponse.json({ ok: true, added, notAdded, uids }); }",
    "export async function POST() { return NextResponse.json({ ok: true, added: marks.length, notAdded }); }",
    "export async function POST() { return NextResponse.json({ ok: true, added, id }); }",
  ]) {
    assert.notDeepEqual(writeAnswerProblems(source, ["POST"], true), [], `the scan let through: ${source}`);
  }
  // A press that stopped part way: its error and how many it dealt with, only for a write listed as answering counts,
  // and nothing more even then.
  const stopped = "export async function POST() { return NextResponse.json({ error: STOPPED, done }, { status: 500 }); }";
  assert.deepEqual(writeAnswerProblems(stopped, ["POST"], true), []);
  assert.notDeepEqual(writeAnswerProblems(stopped, ["POST"]), [], "a stop with a count passes for a write not listed as answering counts");
  for (const source of [
    "export async function POST() { return NextResponse.json({ error: STOPPED, done, uid }); }",
    "export async function POST() { return NextResponse.json({ error: STOPPED, done: uids.slice(0, done) }); }",
    "export async function POST() { return NextResponse.json({ error: STOPPED, done: flags.length }); }",
    "export async function POST() { return NextResponse.json({ error: entry.reason, done }); }",
    "export async function POST() { return NextResponse.json({ error: `${STOPPED} ${names}`, done }); }",
  ]) {
    assert.notDeepEqual(writeAnswerProblems(source, ["POST"], true), [], `the scan let through: ${source}`);
  }
});

test("WRITES: every mutating handler that reaches a flag is listed as a write or an opening, in every export form, both ways", () => {
  const seen = new Map();
  for (const [path, file] of TREE) {
    if (!/\/route\.ts$/.test(path)) continue;
    const inTree = FLAG_ROUTE_TREES.some((tree) => path.startsWith(`${tree}/`));
    const listed = FLAG_READERS.get(path)?.does;
    if (!inTree && !file.reaches && !["writes", "opens"].includes(listed)) continue;
    const { handlers, unreadable } = mutatingHandlersOf(file.raw);
    assert.deepEqual(unreadable, [], `${path} exports a handler in a form this scan cannot read`);
    for (const { method } of handlers) seen.set(`${path}#${method}`, FLAG_HANDLERS.get(`${path}#${method}`) ?? "unlisted");
  }
  assert.deepEqual([...seen].filter(([, does]) => does === "unlisted").map(([key]) => key), [], "a mutating handler that reaches a flag is not listed as a write or an opening");
  assert.deepEqual([...FLAG_HANDLERS.keys()].filter((key) => !seen.has(key)), [], "a listed handler is gone");
  // A file listed as a write has only writes; one listed as an opening, only openings.
  for (const [key, does] of FLAG_HANDLERS) assert.equal(FLAG_READERS.get(key.split("#")[0])?.does, does, `${key} is a ${does} in a file listed otherwise`);
});

test("WRITES: every write answers { ok, id } or an error, and returns nothing else", () => {
  const writes = new Map();
  for (const [key, does] of FLAG_HANDLERS) {
    if (does !== "writes") continue;
    const [path, method] = key.split("#");
    writes.set(path, [...(writes.get(path) ?? []), method]);
  }
  assert.ok(writes.size >= 2, "the scan holds fewer write routes than there are");
  for (const [path, methods] of writes) {
    // The take-off's answers are its own, held to them by their own scan; every other write keeps the { ok, id } rule,
    // or a count where the write is listed as answering one.
    if (path === TAKE_OFF_ROUTE) {
      assert.deepEqual(writeAnswerProblems(TREE.get(path).raw, methods, takeOffAnswerProblem), [], `${path} answers more than its own keys or an error`);
      continue;
    }
    const counts = methods.some((method) => COUNT_ANSWERS.has(`${path}#${method}`));
    assert.deepEqual(writeAnswerProblems(TREE.get(path).raw, methods, counts), [], `${path} answers more than { ok, id } or an error`);
  }
  // Every count answer listed is a write that is there.
  for (const key of COUNT_ANSWERS) assert.equal(FLAG_HANDLERS.get(key), "writes", `${key} is listed as answering counts and is not a write`);
});

test("WRITES: the take-off's own scan lets through its answers and catches one that says more", () => {
  const passes = [
    "export async function POST() { return NextResponse.json({ ok: true, emails, said }); }",
    "export async function POST() { return NextResponse.json({ ok: true, emails: { sent: 0, suppressed: 0, failed: 0 }, said: `${ALREADY_OFF} Nobody was emailed.` }); }",
    "export async function POST() { return NextResponse.json({ error: err.message, ...(err.emails !== null ? { emails: err.emails } : {}) }, { status: 409 }); }",
    "export async function POST() { return NextResponse.json({ error: INTAKE_REFUSAL.flagAdmin }, { status: 403 }); }",
    "export async function POST() { return NextResponse.json({ ok: true, preview: { emails: plan.emails, sheet: sheetWords(plan.facts), limit, ...(question ? { intake: question } : {}) } }); }",
  ];
  for (const source of passes) assert.deepEqual(writeAnswerProblems(source, ["POST"], takeOffAnswerProblem), [], source);
  for (const source of [
    "export async function POST() { return NextResponse.json({ ok: true, id }); }",
    "export async function POST() { return NextResponse.json({ ok: true, emails, said, flag: entry }); }",
    "export async function POST() { return NextResponse.json({ ok: true, emails: flagEntries, said }); }",
    "export async function POST() { return NextResponse.json({ ok: true, emails, said: `${said} ${flagEntries.length}` }); }",
    "export async function POST() { return NextResponse.json({ error: entry.reason }); }",
    "export async function POST() { return NextResponse.json({ ok: true, preview: { emails: plan.emails, flag: flagEntries } }); }",
    "export async function POST() { return NextResponse.json({ ok: true, preview: { emails: plan.emails, sheet: flagEntries } }); }",
  ]) {
    assert.notDeepEqual(writeAnswerProblems(source, ["POST"], takeOffAnswerProblem), [], `the scan let through: ${source}`);
  }
});

test("WRITES: the one write outside the admin area refuses a flag from anybody but an admin, and on their own record", () => {
  for (const [path, why] of WRITERS_OUTSIDE_THE_ADMIN_AREA) {
    assert.ok(why.length >= 40, `${path}: a reason is missing or too short to be one`);
    assert.equal(FLAG_READERS.get(path)?.does, "writes", `${path} is not listed as a write`);
  }
  const code = codeOf(...TAKE_OFF_ROUTE.split("/"));
  // Refused before the person's row on the run is read, and the flag read and written only inside the transaction.
  const refusal = code.indexOf("if (!isAdmin) return NextResponse.json({ error: INTAKE_REFUSAL.flagAdmin }, { status: 403 });");
  assert.ok(refusal > 0, "the take-off does not refuse a flag from anybody but an admin");
  assert.ok(refusal < code.indexOf("const rowSnap = await rowRef.get();"), "the person is read before a flag from a non-admin is refused");
  assert.match(code, /if \(uid === actor\.uid\) return NextResponse\.json\(\{ error: INTAKE_REFUSAL\.flagOwn \}, \{ status: 400 \}\);/);
  assert.match(code, /const FLAGS_COLLECTION = "memberConductFlags";/);
  assert.match(code, /const flagRef = flagInput \? db\.collection\(FLAGS_COLLECTION\)\.doc\(uid\) : null;/);
  assert.match(code, /const \[member, record\] = await tx\.getAll\(db\.collection\("users"\)\.doc\(uid\), flagRef\);/);
  assert.match(code, /if \(flagRef && flagEntries\) tx\.set\(flagRef, storedFlagDoc\(uid, flagEntries, now\)\);/);
  // A full record is an opening, recorded before the refusal says so.
  assert.match(code, /openConductFlagRecorded\(db, \{ actorUid: actor\.uid, actorName: flagActorName\(actor\.displayName\), subjectUid: uid, where: "record" \}, async \(\) => true\)/);
});

test("WRITES: no flag route writes a person's own account document; every write is to the flags document", () => {
  for (const [path, { does }] of FLAG_READERS) {
    if (!path.startsWith("app/api/")) continue;
    const code = codeOf(...path.split("/"));
    // The account document is read to know the member is there, never written.
    assert.doesNotMatch(code, /collection\(\s*["'`]users["'`]\s*\)\s*\.doc\([^)]*\)\s*\.(?:set|update|create|delete)\(/, `${path} writes an account document`);
    if (does !== "writes") {
      assert.doesNotMatch(code, /\b(?:tx|batch|transaction)\.(?:set|update|create|delete)\(|\.(?:set|update|delete)\(\s*\{/, `${path} writes and is not listed as a write`);
      continue;
    }
    // The take-off writes the seat, the run's records and the History beside the flag: its flag write is held above.
    if (path === TAKE_OFF_ROUTE) continue;
    const targets = [...code.matchAll(/\b(?:tx|batch|transaction)\.(?:set|update|create|delete)\(\s*([\w.]+)/g)].map((m) => m[1]);
    assert.ok(targets.length > 0, `${path}: the scan found no write`);
    assert.deepEqual([...new Set(targets)], ["ref"], `${path} writes something besides the flags document`);
    assert.match(code, /const COLLECTION = "memberConductFlags";/);
    assert.match(code, /const ref = db\.collection\(COLLECTION\)\.doc\(uid\);/);
    assert.doesNotMatch(code, /(?<!tx|batch|transaction)\.(?:set|update|create)\(/, `${path} writes outside its transaction`);
  }
});

test("NAMES: an admin whose name is not known is recorded as \"An admin\", by every route that records who", () => {
  const { flagActorName } = flags;
  assert.equal(flagActorName(""), "An admin");
  assert.equal(flagActorName(undefined), "An admin");
  assert.equal(flagActorName(null), "An admin");
  assert.equal(flagActorName("   "), "An admin");
  assert.equal(flagActorName("  A  name\nhere "), "A name here");
  assert.equal(flagActorName("x".repeat(200)).length, CONDUCT_FLAG_FIELD_LIMITS.name);
  for (const [key] of FLAG_HANDLERS) {
    const path = key.split("#")[0];
    assert.match(codeOf(...path.split("/")), /flagActorName\(actor\.displayName\)/, `${path} records who without the fallback name`);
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
  assert.deepEqual(Object.keys(opened.body).sort(), ["entries", "openings", "shown"]);
  assert.deepEqual(opened.body.shown, [], "nobody has been shown the marker about Amara");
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

test("HANDLER: every write answers { ok, id } and nothing else; adding records no opening, changing and removing record one first", async () => {
  const { w, route, openings } = await flagWorld();
  const added = await w.call("rowan", route.add.POST, { uid: "amara" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.deepEqual(Object.keys(added.body).sort(), ["id", "ok"]);
  assert.equal(added.body.ok, true);
  assert.equal(openings().length, 0, "adding a flag recorded an opening");
  const stored = w.world.db.read("memberConductFlags/amara");
  assert.deepEqual(stored.entries.map((each) => each.id), ["zachflag0001", added.body.id]);
  // CHANGED ON PURPOSE: whether a change or a removal goes through says
  // whether the record holds that flag, so each records an opening first.
  const changed = await w.call("rowan", route.entry.PATCH, { uid: "amara", entryId: added.body.id }, { body: { kind: "record" } });
  assert.deepEqual(changed.body, { ok: true, id: added.body.id });
  assert.equal(openings().length, 1);
  const removed = await w.call("rowan", route.entry.DELETE, { uid: "amara", entryId: added.body.id });
  assert.deepEqual(removed.body, { ok: true, id: added.body.id });
  assert.equal(openings().length, 2);
  for (const row of openings()) assert.deepEqual([row.kind, row.actorUid, row.subjectUid, row.where], ["conduct-flag", "rowan", "amara", "record"]);
  for (const answer of [added, changed, removed]) assert.doesNotMatch(JSON.stringify(answer.body), NOTHING_OF_A_FLAG);
  // A refusal of a write says nothing of the record either.
  const gone = await w.call("rowan", route.entry.PATCH, { uid: "amara", entryId: "notthereabc1" }, { body: { kind: "record" } });
  assert.equal(gone.status, 404);
  assert.deepEqual(Object.keys(gone.body), ["error"]);
  assert.equal((await w.call("rowan", route.add.POST, { uid: "nobody-here" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) })).status, 404);
});

test("HANDLER: changing or removing any flag id, the fixed one included, with or without a flag, is an opening recorded before the answer", async () => {
  const { w, route, openings } = await flagWorld();
  // Dev has a flag from before there were several; Fola has none.
  w.world.db.seed("memberConductFlags/dev", { uid: "dev", flagged: true, reason: OLD_REASON, byUid: "rowan", byName: "Rowan Hale", at: AT });
  const asks = [
    ["PATCH", "dev", EARLIER_FLAG_ID, { kind: "record" }, 200],
    ["PATCH", "fola", EARLIER_FLAG_ID, { kind: "record" }, 404],
    ["PATCH", "dev", "madeupflag01", { kind: "record" }, 404],
    ["PATCH", "fola", "madeupflag01", { kind: "record" }, 404],
    ["DELETE", "fola", EARLIER_FLAG_ID, undefined, 404],
    ["DELETE", "dev", "madeupflag01", undefined, 404],
    ["DELETE", "fola", "madeupflag01", undefined, 404],
    ["DELETE", "dev", EARLIER_FLAG_ID, undefined, 200],
  ];
  for (const [method, uid, entryId, body, status] of asks) {
    const before = openings().length;
    const db = w.world.db;
    const collection = db.collection;
    // The order of what is asked of the database: the opening comes before the record is read.
    const asked = [];
    db.collection = (name) => {
      asked.push(name);
      return collection(name);
    };
    let answer;
    try {
      answer = await w.call("zach", route.entry[method], { uid, entryId }, { body });
    } finally {
      db.collection = collection;
    }
    assert.equal(answer.status, status, `${method} ${uid} ${entryId}: ${JSON.stringify(answer.body)}`);
    assert.equal(openings().length, before + 1, `${method} ${uid} ${entryId} answered without an opening`);
    assert.deepEqual(openings().at(-1).subjectUid, uid);
    const opened = asked.indexOf("recordOpenings");
    assert.ok(opened > -1 && opened < asked.indexOf("memberConductFlags"), `${method} ${uid} ${entryId} read the record before the opening`);
  }
  // When the opening cannot be recorded, neither route answers anything that depends on the record, nor writes.
  w.world.db.seed("memberConductFlags/dev", { uid: "dev", flagged: true, reason: OLD_REASON, byUid: "rowan", byName: "Rowan Hale", at: AT });
  const db = w.world.db;
  const collection = db.collection;
  const asked = [];
  db.collection = (name) => {
    asked.push(name);
    if (name !== "recordOpenings") return collection(name);
    return { doc: () => ({ create: async () => { throw new Error("the record of openings refused the write"); } }) };
  };
  const mute = console.error;
  console.error = () => {};
  const before = w.everything();
  try {
    const answers = [];
    for (const [method, uid, entryId, body] of [
      ["PATCH", "dev", EARLIER_FLAG_ID, { kind: "record" }],
      ["PATCH", "fola", EARLIER_FLAG_ID, { kind: "record" }],
      ["DELETE", "dev", EARLIER_FLAG_ID, undefined],
      ["DELETE", "fola", "madeupflag01", undefined],
    ]) {
      const answer = await w.call("zach", route.entry[method], { uid, entryId }, { body });
      assert.equal(answer.status, 500);
      assert.deepEqual(Object.keys(answer.body), ["error"]);
      answers.push(answer.body);
    }
    assert.equal(new Set(answers.map((body) => JSON.stringify(body))).size, 1, "a shut route answers differently with and without a flag");
    assert.ok(!asked.includes("memberConductFlags"), "a record was read though its opening was never recorded");
  } finally {
    db.collection = collection;
    console.error = mute;
  }
  assert.equal(w.everything(), before, "a shut route wrote something");
});

test("HANDLER: a record left behind by an account deleted part way can only have its flags removed, after an opening", async () => {
  const { w, route, openings, entry } = await flagWorld();
  // The account is gone; its flags were not.
  w.world.db.seed("memberConductFlags/gone-account", { uid: "gone-account", entries: [entry("leftbehind01", "record", "A note.", ZACH), entry("leftbehind02", "prioritise", "Another note.", ZACH)], updatedAt: AT });
  const drawn = await w.call("rowan", route.list.POST, {});
  const gone = drawn.body.rows.filter((row) => row.uid === "gone-account");
  assert.equal(gone.length, 2);
  for (const row of gone) {
    assert.equal(row.accountGone, true);
    assert.equal(row.name, "", "a deleted account's row shows a name");
    assert.equal(row.goBy, null);
  }
  assert.equal(drawn.body.rows.find((row) => row.uid === "amara").accountGone, false);
  // Adding and changing stay refused; removing goes through, each after an opening.
  const before = openings().length;
  assert.equal((await w.call("rowan", route.add.POST, { uid: "gone-account" }, { body: entryInput({ lookAgainOn: dayAhead(30) }) })).status, 404);
  const changed = await w.call("rowan", route.entry.PATCH, { uid: "gone-account", entryId: "leftbehind01" }, { body: { kind: "record" } });
  assert.equal(changed.status, 404);
  assert.deepEqual(Object.keys(changed.body), ["error"]);
  assert.equal(w.world.db.read("memberConductFlags/gone-account").entries.length, 2);
  const removed = await w.call("rowan", route.entry.DELETE, { uid: "gone-account", entryId: "leftbehind01" });
  assert.deepEqual(removed.body, { ok: true, id: "leftbehind01" });
  assert.equal(openings().length, before + 2, "a change or a removal answered without an opening");
  assert.deepEqual(w.world.db.read("memberConductFlags/gone-account").entries.map((each) => each.id), ["leftbehind02"]);
  await w.call("rowan", route.entry.DELETE, { uid: "gone-account", entryId: "leftbehind02" });
  assert.equal(w.world.db.read("memberConductFlags/gone-account"), undefined, "the last flag left behind did not take the document with it");
  // Still an admin's, never in view-as, and an id with no account and no record is no member.
  assert.equal((await w.call("amara", route.entry.DELETE, { uid: "gone-account", entryId: "leftbehind02" })).status, 403);
  assert.equal((await w.call("rowan", route.entry.DELETE, { uid: "gone-account", entryId: "leftbehind02" }, { viewAs: true })).status, 403);
  assert.equal((await w.call("rowan", route.entry.DELETE, { uid: "gone-account", entryId: "leftbehind02" })).status, 404);
});

test("WORDS: a deleted account's row on the Flags page shows no name and says the account has been deleted", () => {
  const list = readFileSync(join(SRC, "features", "admin", "flags", "FlagsList.tsx"), "utf8").replace(/\s+/g, " ");
  const gone = list.indexOf("{row.accountGone ? (");
  assert.ok(gone > -1, "the list does not draw a deleted account's row on its own");
  const branch = list.slice(gone, list.indexOf(") : (", gone));
  assert.ok(branch.includes("This account has been deleted."));
  assert.doesNotMatch(branch, /row\.name|StaffNameText|InitialsChip|recordFromFlags/, "a deleted account's row draws a name or a link to a record");
  assert.ok(branch.includes("Remove the flag"));
  assert.ok(list.includes('moreLabel="Show more"'), "the list's foot does not say Show more");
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
  // The rewording, the opening and the removal: each an opening, and all kept.
  assert.equal(openings().length, 3);
  assert.doesNotMatch(w.everything(), /Missed three sessions/, "a removed flag's words are still stored");
  const after = await w.call("rowan", route.open.POST, { uid: "amara" });
  assert.deepEqual(after.body.entries, []);
  assert.equal(after.body.openings[0].count, 4, "the openings did not outlast the flag");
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

test("HANDLER: who set, wrote, changed and opened a flag is named in full, from their account now; a gone account keeps the name kept", async () => {
  const { w, route, entry } = await flagWorld();
  // Kept beside the flag by a first name alone, as a session's name can be.
  const short = (by) => ({ ...by, name: by.name.split(" ")[0] });
  w.world.db.seed("memberConductFlags/amara", {
    uid: "amara",
    entries: [{ ...entry("zachflag0001", "deprioritise", REASON, short(ZACH), COURSE), changedByUid: "rowan", changedByName: "Rowan", changedAt: AT }],
    updatedAt: AT,
  });
  w.world.db.seed("memberConductFlags/dev", { uid: "dev", entries: [entry("goneflag0001", "record", REASON, { uid: "gone-admin", name: "Gwen" })], updatedAt: AT });
  const list = await w.call("rowan", route.list.POST, {});
  const setBy = Object.fromEntries(list.body.rows.map((row) => [row.entryId, row.setByName]));
  assert.deepEqual(setBy, { rowanflag001: "Rowan Hale", zachflag0001: "Zach Levin", goneflag0001: "Gwen" });
  const opened = await w.call("rowan", route.open.POST, { uid: "amara" });
  const [one] = opened.body.entries;
  assert.deepEqual([one.setByName, one.reasonByName, one.changedByName], ["Zach Levin", "Zach Levin", "Rowan Hale"]);
});

test("WORDS: every day on the Flags page and a flag's card is the site's own form, with no comma, and its year when that is not this year's", async () => {
  const { shortDate } = await loadTs("features/events/eventWhen.ts");
  const now = new Date("2027-03-17T10:00:00Z");
  assert.equal(flags.flagDayWords("2027-06-27", now), "Sun 27 Jun");
  assert.equal(flags.flagWhenWords(new Date("2027-01-04T10:00:00Z"), now), "Mon 4 Jan");
  // A day to look again next year, or a flag set last year, says its year.
  assert.equal(flags.flagDayWords("2028-02-29", now), "Tue 29 Feb 2028");
  assert.equal(flags.flagWhenWords(new Date("2026-12-27T10:00:00Z"), now), "Sun 27 Dec 2026");
  assert.equal(flags.flagWhenWords(null, now), "a day not recorded");
  // Through the site's shared formatter for a day, with its year only when that is not this year's.
  for (const day of ["2027-01-01", "2027-06-27", "2028-02-29", "2026-11-30"]) {
    assert.equal(flags.flagDayWords(day, now), shortDate(new Date(`${day}T12:00:00Z`), now), day);
    assert.doesNotMatch(flags.flagDayWords(day, now), /,/, day);
  }
});

test("PHONE: a person's name on the Flags page is a touch target of 44px", () => {
  const css = readFileSync(join(REPO_ROOT, "src", "features", "admin", "flags", "FlagsList.module.css"), "utf8");
  const phone = css.slice(css.indexOf("@media (max-width: 48rem)"));
  const rule = phone.slice(phone.indexOf(".name {"), phone.indexOf("}", phone.indexOf(".name {")));
  assert.match(rule, /min-height: 2\.75rem;/);
  assert.match(rule, /display: inline-flex;/);
});
