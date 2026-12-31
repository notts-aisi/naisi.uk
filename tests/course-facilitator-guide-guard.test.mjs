/**
 * FACILITATOR MATERIAL REACHES NO MEMBER AND NO WEEK.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class
 *
 * A course's facilitator guide (session plans, week notes with their answer
 * keys, printables) is for the course's facilitators, its programme's lead
 * and admins (`src/lib/courses/facilitatorGuide/access.ts`). It leaks in two
 * ways nobody would see from one file:
 *
 *  1. A PAGE OR ROUTE THAT READS IT WITHOUT THE GATE. A new page under
 *     `/learn` imports the store, or a helper that wraps it, and draws a week
 *     plan for whoever opens the page. Nothing about the page looks wrong.
 *  2. A WEEK THAT CARRIES IT. Anyone signed in can read a week's document
 *     (`firestore.rules`, `isSignedIn()` on the run's weeks). A writer of
 *     weeks that copies a guide document in, or a week loader that accepts a
 *     session plan pasted in the wrong box, publishes the answer keys to
 *     every account.
 *
 * ## What this guard walks
 *
 *  1. Every file under `src` that names the guide's collection is the stored
 *     shape or the store. Nothing else touches it.
 *  2. Every page and route whose imports reach the store is listed below with
 *     the gate it calls, and calls it before it reads; the reader proof is
 *     minted in the gate's file and nowhere else; and no file in the browser
 *     reaches the store or the gate at all.
 *  3. Every file that writes a week reaches nothing of the guide but the one
 *     module that refuses it (`recognise.ts`), the week document's shape has
 *     no field for it, and the week loader refuses it before it can save.
 *  4. `firestore.rules` shuts the collection to every browser.
 *
 * Each list is checked in both directions, with a reason per entry, and the
 * scanner is shown to see what it claims to.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveImport, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

/** Each file under `src`: its path, its code with comments gone and strings kept, and whether it runs in the browser. */
const FILES = new Map(
  [...walkSource(SRC)].map((file) => {
    const raw = readFileSync(file, "utf8");
    return [inSrc(file), { file, code: stripSource(raw, { keepStrings: true }), client: /^\s*["']use client["']/.test(raw) }];
  }),
);

/** The files a file pulls values from, under `src`. A type-only import brings nothing that runs. */
function importsOf(path) {
  const { file, code } = FILES.get(path);
  const out = [];
  const statement = /(?:^|\n)[ \t]*((?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["'])/g;
  for (const match of code.matchAll(statement)) {
    if (/^(?:import|export)\s+type\b/.test(match[1])) continue;
    const target = resolveImport(file, match[2], SRC);
    if (target) out.push(inSrc(target));
  }
  for (const match of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) {
    const target = resolveImport(file, match[1], SRC);
    if (target) out.push(inSrc(target));
  }
  return out;
}

/** Every file `path` reaches through its value imports, itself included. */
function reach(path) {
  const seen = new Set([path]);
  const queue = [path];
  while (queue.length > 0) {
    for (const next of importsOf(queue.shift())) {
      if (FILES.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

const STORE = "lib/courses/facilitatorGuide/store.ts";
const ACCESS = "lib/courses/facilitatorGuide/access.ts";
const RECORD = "lib/firestore/courseFacilitatorGuide.ts";
const RECOGNISE = "lib/courses/facilitatorGuide/recognise.ts";

const isEntry = (path) => path.startsWith("app/") && /\/(page|route|layout)\.tsx?$/.test(path);

// ---------------------------------------------------------------------------
// 1. One place touches the collection
// ---------------------------------------------------------------------------

/** The files that name the collection, and why. */
const NAMES_THE_COLLECTION = {
  [RECORD]: "defines it: the collection's name, the document id, the stored shape and its normaliser, and nothing that reads or writes",
  [STORE]: "every read and write of it, each behind the reader or writer proof only the gate mints",
};

describe("1. one place touches the facilitator guide's collection", () => {
  test("the scan is reading: it sees the tree and the store", () => {
    assert.ok(FILES.size > 400, `only ${FILES.size} files were read`);
    assert.ok(FILES.get(STORE).code.includes("COURSE_FACILITATOR_GUIDE_COLLECTION"));
  });

  test("only the stored shape and the store name it", () => {
    const naming = [...FILES]
      .filter(([, { code }]) => code.includes('"courseFacilitatorGuide"') || code.includes("COURSE_FACILITATOR_GUIDE_COLLECTION"))
      .map(([path]) => path)
      .sort();
    assert.deepEqual(naming, Object.keys(NAMES_THE_COLLECTION).sort(), "a file names the facilitator guide's collection and is not the store: read and write it through src/lib/courses/facilitatorGuide/store.ts, behind the gate");
    for (const [path, why] of Object.entries(NAMES_THE_COLLECTION)) assert.ok(why.length > 40, `${path} needs its reason`);
  });
});

// ---------------------------------------------------------------------------
// 2. Every reader asks the gate first
// ---------------------------------------------------------------------------

/**
 * Every page, route and module that reaches the store, the gate it calls,
 * and why its readers may read what it reads. `gate` is the call the file
 * must make before its first read of the store; null for the course's
 * destroy, which reads addresses and a count and nothing a document says.
 */
const READERS = {
  "app/(app)/learn/facilitator-guide/[courseId]/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "the course page: the titles of every week and document loaded, for the gate's three, and for a facilitator their own next session from the groups the gate read to admit them; the one calm answer for everybody else",
  },
  "app/(app)/learn/facilitator-guide/[courseId]/[doc]/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "a week's or a document's page: the documents themselves, for the gate's three, and for a facilitator the way to their own group and its register, from the groups the gate read to admit them; the one calm answer for everybody else",
  },
  "app/(app)/admin/courses/[courseId]/facilitator-guide/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "the admin's loader page, behind requireAdminPage, which lists what is loaded where by its titles",
  },
  "app/api/courses/[courseId]/facilitator-guide/route.ts": {
    gate: "facilitatorGuideReader(",
    why: "the titles of a course's guide for a facilitator's Home, which links this week's page and the course page from them, for the gate's three; one 403 for everybody else",
  },
  "app/api/courses/[courseId]/facilitator-guide/[slot]/route.ts": {
    gate: "facilitatorGuideWriter(",
    why: "the loader: copy, read and save one document, for admins and the lead of a programme naming a live run of the course, never in a view-as session",
  },
  "app/api/courses/[courseId]/facilitator-guide/printables/pdf/route.ts": {
    gate: "facilitatorGuideReader(",
    why: "a course's printables as an A4 PDF, one session's or the whole document's, drawn on request for the gate's three; the one calm sentence and not a byte of a PDF for everybody else",
  },
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/page.tsx": {
    gate: "facilitatorGuideWriter(",
    why: "a programme's Weeks tab, for its lead and admins: for an admin alone, whether the course's Handbook and Printables are loaded, by title and the day each was saved, read behind facilitatorGuideWriter for this course, so Course documents can offer each one's loader, and on an intake's outline which weeks' session plans are loaded, from the guide's index of titles behind facilitatorGuideReader once the writer's gate has admitted them; the lead is read nothing",
  },
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "a week's page on a programme's Weeks tab, for its lead and admins: the titles loaded in the week's session plan and notes, for the guide box, read only behind facilitatorGuideWriter too",
  },
  "app/(app)/learn/[runId]/group/[groupId]/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "a facilitator's group page: which weeks have something, by title, for the ticket's link to this week, and whether anything is loaded at all, for its link to the guide's course page; the page itself is its live facilitators' and admins'",
  },
  "app/(app)/learn/[runId]/group/[groupId]/register/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "a group's register: which weeks have something, by title, for the link to the register's week above its table, asked of the guide's own gate and never the register's, so somebody given one session or a run's track lead, whom the guide refuses, is drawn nothing",
  },
  "app/(app)/learn/[runId]/page.tsx": {
    gate: "facilitatorGuideReader(",
    why: "the programme page: which weeks have something, by title, for About this course's guide row and each group card's week, asked only for a facilitator, a lead or an admin and handed to the client component only for somebody the guide admits, so a member's page asks nothing and carries nothing of it",
  },
  "lib/courses/allocationPublish.ts": {
    gate: "facilitatorGuideReaderForGroup(",
    why: "Publish's plan: which weeks of the course's guide have something, by title, asked through the facilitators' door for each group it tells, so their email says week 1's guide is on their group page only while that page shows it; nothing a document says leaves the plan",
  },
  "lib/courses/seeItAs/home.ts": {
    gate: "facilitatorGuideReaderForGroup(",
    why: "See it as's course home for a facilitator of a group, for an admin or the run's lead: which weeks of the course's guide have something, by title, asked through the facilitators' door for that group, as that facilitator's own home is handed them; the links are drawn and lead nowhere, and nothing a document says is read",
  },
  "lib/courses/weekPlanEdit/guide.ts": {
    gate: null,
    why: "a run's week plan, before a week's number changes: which week numbers of the course's guide hold a session plan or notes, by slot alone, so no week moves under one; nothing a document says is read",
  },
  "lib/firestore/courseDeletion.ts": {
    gate: null,
    why: "the course's destroy, an admin's typed confirmation: it counts the course's documents and deletes them by address, reading nothing they say",
  },
};

/**
 * Pages and routes that reach the store only through a listed module that
 * reads nothing a document says (the course's destroy), and do not import the
 * store themselves. Each names that module.
 */
const THROUGH = {
  "app/(app)/see-as/[runId]/[role]/page.tsx": {
    via: "lib/courses/seeItAs/home.ts",
    why: "See it as's course home, behind its own gate (an admin or the run's lead): a facilitator's home is handed which weeks of the guide have something through See it as's builder, asked of the facilitators' door for the group, and the page reads nothing of the guide itself",
  },
  "app/api/courses/[courseId]/destroy/route.ts": {
    via: "lib/firestore/courseDeletion.ts",
    why: "destroys a course, which deletes its facilitator guide by address in the engine's final batch",
  },
  "app/api/courses/[courseId]/destroy-manifest/route.ts": {
    via: "lib/firestore/courseDeletion.ts",
    why: "counts what a course's destroy would take, the guide's documents among them, as a number",
  },
  "app/api/courses/runs/[runId]/week-plan/route.ts": {
    via: "lib/courses/weekPlanEdit/guide.ts",
    why: "changes a run's week plan, asking first which week numbers of the course's guide hold something, by slot alone, and reads nothing a document says",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/start-from/route.ts": {
    via: "lib/courses/weekPlanEdit/guide.ts",
    why: "starting an intake from its course's intake on an earlier term writes its run's week plan through the week plan's own judgement, asking first which week numbers of the course's guide hold something, by slot alone, and reads nothing a document says",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/route.ts": {
    via: "lib/courses/weekPlanEdit/guide.ts",
    why: "an intake's dates write its run's week plan through the week plan's own judgement, asking first which week numbers of the course's guide hold something, by slot alone, and reads nothing a document says",
  },
  "app/api/courses/runs/[runId]/destroy/route.ts": {
    via: "lib/firestore/courseDeletion.ts",
    why: "destroys a run through the same engine, whose run cascade never touches a course's guide",
  },
  "app/api/courses/runs/[runId]/destroy-manifest/route.ts": {
    via: "lib/firestore/courseDeletion.ts",
    why: "counts what a run's destroy would take, through the same engine, and no course's guide is in it",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/different-group/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "moves somebody to a group they asked for through the move writer, which names Publish's markers from allocationPublish; it reads nothing of the guide",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "a reminder of a group answer writes the group email from the facts the press writes it from (groupAnswerFactsOf) and asks the press's test of it; it reads nothing of the guide",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind-everyone/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Remind everyone reminds group answers through the same reminder, which writes the group email from the press's facts and asks the press's test of it; it reads nothing of the guide",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/more-time/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "more time draws the offer's days through the reminder's module, which also holds Remind everyone and so the group reminder's import of the press's facts; it reads nothing of the guide",
  },
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/offers/page.tsx": {
    via: "lib/courses/allocationPublish.ts",
    why: "the Offers view, whose asks for a different group are decided through the move writer, which names Publish's markers from allocationPublish; it reads nothing of the guide",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "moving somebody to another group for good mid-term forgets Publish's markers for the move by Publish's own marker ids, and reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/approve/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "approving a member's request to change group makes the move through the staff move's own writer, which forgets Publish's markers for the move by Publish's own marker ids, and reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/decline/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "declining a member's request to change group shares its module with the approval, which moves through the staff move's writer and its Publish marker ids; declining itself writes the decision and reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/reply/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "replying to a member's request to change group shares its module with the approval, which moves through the staff move's writer and its Publish marker ids; a reply reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/take/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "taking a member's request to change group shares its module with the approval, which moves through the staff move's writer and its Publish marker ids; taking it reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/withdraw/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "withdrawing a request to change group shares its module with the approval, which moves through the staff move's writer and its Publish marker ids; withdrawing reads nothing of the guide",
  },
  "app/api/courses/requests/[requestId]/move/dismiss/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "dismissing a declined request to change group shares its module with the approval, which moves through the staff move's writer and its Publish marker ids; dismissing reads nothing of the guide",
  },
  "app/api/courses/runs/[runId]/allocate/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "a move made mid-term on the allocation board goes through the same writer as the move page, which takes Publish's marker ids from its module, and the board's move reads nothing of the guide",
  },
  "app/api/courses/runs/[runId]/allocation/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "the allocation board's account of what Publish would send, read through Publish's own plan: counts and names of people, never a word of an email or of the guide",
  },
  "app/api/courses/runs/[runId]/allocation/publish/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Publish itself, which sends each facilitator the email its plan wrote, promising week 1's guide only while their group page shows it",
  },
  "app/api/courses/runs/[runId]/allocation/publish/notes/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Outside the times they gave, on Publish's own page: reads Publish's plan for who it waits on a note for, and shows nothing of the guide",
  },
  "app/api/courses/runs/[runId]/allocation/publish/preview/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Publish's own page showing the two emails as each person will get them: the plan's first facilitators' email, saying of week 1's guide what a press would",
  },
  "app/api/courses/runs/[runId]/allocation/publish/test/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Send a test to me: the plan's first facilitators' email, to the presser's own address, saying of week 1's guide what the press would",
  },
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/times/page.tsx": {
    via: "lib/courses/allocationPublish.ts",
    why: "the Groups tab's times, which take only the address of the facilitators' told markers from Publish's module (through groupTimes/told.ts) and never ask its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/time/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "a group's time, changed from the Groups tab, which takes only the address of the facilitators' told markers from Publish's module and never asks its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/arrangement/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "an admin's proposed arrangement into groups, which reads the run's groups the way the Groups tab's times do, taking only the address of the facilitators' told markers from Publish's module and never asking its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/arranging/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "the programme's lead's arranging on People in groups reading the run's groups when it opens and again after a change, which reads them the way the Groups tab's times do, taking only the address of the facilitators' told markers from Publish's module and never asking its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/circles/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Circles' arranging (an admin's, on People in groups shown as Rings) reading the run's groups when it opens and again after a change, which reads them the way the Groups tab's times do, taking only the address of the facilitators' told markers from Publish's module and never asking its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "the Groups tab's own route, which takes only the address of the facilitators' told markers from Publish's module and never asks its plan",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/start/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "starting a group on an intake's placing board, which makes it the way the Groups tab's own route does (taking only the address of the facilitators' told markers from Publish's module) and places people through the allocate route, and never asks Publish's plan or reads the guide",
  },
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/suggest/route.ts": {
    via: "lib/courses/allocationPublish.ts",
    why: "Suggest groups on an intake's placing board, whose Use these groups makes each new group through the same make-a-group function as starting one (taking only the address of the facilitators' told markers from Publish's module) and places people through the allocate route, and never asks Publish's plan or reads the guide",
  },
};

/** The store's reads that hand a document's words or titles back. */
const READS = /\b(?:readGuideIndex|readGuidePage|readGuideSlot|saveGuideSlot|readCourseDocumentsLoaded)\(/;

/** What `path` reaches when `skip` is taken out of the tree. */
function reachWithout(path, skip) {
  const seen = new Set([path]);
  const queue = [path];
  while (queue.length > 0) {
    for (const next of importsOf(queue.shift())) {
      if (next === skip || !FILES.has(next) || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

describe("2. every page and route that reaches the guide asks the gate first", () => {
  test("everything that reaches the store is listed, and everything listed reaches it", () => {
    const reaching = [...FILES.keys()]
      .filter((path) => path !== STORE && (isEntry(path) || importsOf(path).includes(STORE)) && reach(path).has(STORE))
      .sort();
    assert.deepEqual(
      reaching,
      [...Object.keys(READERS), ...Object.keys(THROUGH)].sort(),
      "these reach the facilitator guide's store and are not listed, or are listed and no longer reach it. A page or " +
        "route that reads the guide asks facilitatorGuideReader (or facilitatorGuideWriter, for loading) before it reads, " +
        "and is listed here with why its readers may see what it shows.",
    );
  });

  test("each one calls its gate, before the first read", () => {
    for (const [path, { gate, why }] of Object.entries(READERS)) {
      assert.ok(why.length > 60, `${path} needs its reason written down`);
      const code = FILES.get(path).code;
      if (gate === null) {
        assert.doesNotMatch(code, READS, `${path} is listed as reading no document, and reads one`);
        assert.match(code, /\bcourseGuideRefs\(|\bcountCourseGuide\(|\bcourseGuideWeekNumbers\(/, `${path} no longer reaches the store`);
        continue;
      }
      const gateAt = code.indexOf(gate);
      const readAt = code.search(READS);
      assert.ok(gateAt >= 0, `${path} does not call ${gate}`);
      assert.ok(readAt < 0 || gateAt < readAt, `${path} reads the guide before it asks ${gate}`);
    }
  });

  test("what reaches it through the destroy engine reaches it no other way, and reads nothing", () => {
    for (const [path, { via, why }] of Object.entries(THROUGH)) {
      assert.ok(why.length > 60, `${path} needs its reason written down`);
      assert.ok(Object.hasOwn(READERS, via), `${path} names ${via}, which is not listed as a reader`);
      assert.equal(reachWithout(path, via).has(STORE), false, `${path} reaches the store some other way than through ${via}`);
      assert.doesNotMatch(FILES.get(path).code, READS, `${path} reads the guide itself`);
    }
  });

  test("the proof of the gate is minted in its own file and nowhere else", () => {
    const minting = [...FILES]
      .filter(([, { code }]) => /\bas\s+Guide(?:Reader|Writer)\b/.test(code))
      .map(([path]) => path);
    assert.deepEqual(minting, [ACCESS]);
    for (const read of ["readGuideIndex", "readGuidePage"]) {
      assert.match(FILES.get(STORE).code, new RegExp(`export async function ${read}\\(db: Firestore, reader: GuideReader`), read);
    }
    for (const write of ["readGuideSlot", "saveGuideSlot", "readCourseDocumentsLoaded"]) {
      assert.match(FILES.get(STORE).code, new RegExp(`export async function ${write}\\(db: Firestore, writer: GuideWriter`), write);
    }
  });

  test("nothing in the browser reaches the store or the gate", () => {
    const offenders = [...FILES]
      .filter(([path, { client }]) => client && (reach(path).has(STORE) || reach(path).has(ACCESS)))
      .map(([path]) => path);
    assert.deepEqual(offenders, []);
    // The scan sees a client file reach what it imports: the paste card reaches the model.
    assert.ok(reach("features/courses/facilitatorGuide/FacilitatorGuideLoader.tsx").has("lib/courses/facilitatorGuide/model.ts"));
  });

  test("the gate admits the three, through the bars that stand", () => {
    const code = FILES.get(ACCESS).code;
    assert.match(code, /if \(user\.role === "admin"\) return mintReader\(courseId, course\.title, "admin"\);/);
    assert.match(code, /isNamedWithStanding\(user, "courseGroups\.facilitatorUids", group\.facilitatorUids\)/);
    assert.match(code, /if \(group\.archived \|\|/);
    assert.match(code, /if \(await programmeLedBy\(db, user, doc\.id\)\) return true;/);
    // The loader's gate admits an admin on an id that is one, for every
    // place, and the lead the reader admits (the Weeks tab's guide box), on a
    // course that is there and not being destroyed, for a week's places
    // alone; nobody else.
    assert.match(code, /function mintWriter\(courseId: string, loads: GuideWriter\["loads"\]\): GuideWriter \{\s*return \{ courseId, loads \} as GuideWriter;\s*\}/);
    assert.match(code, /if \(!isAddressableId\(courseId\)\) return null;\s*if \(user\.role === "admin"\) return mintWriter\(courseId, "every place"\);/);
    assert.match(code, /if \(!\(await liveCourse\(db, courseId\)\)\) return null;\s*if \(await leadsOnCourse\(db, user, courseId\)\) return mintWriter\(courseId, "weeks only"\);\s*return null;/);
    assert.equal([...code.matchAll(/\bmintWriter\(/g)].length, 3, "the writer is minted somewhere else than the loader's gate");
    assert.match(code, /export function writerLoads\(writer: GuideWriter, slot: GuideSlot\): boolean \{\s*return slot\.kind === "week" \|\| writer\.loads === "every place";\s*\}/);
  });

  // The fourth door (December 2026): somebody who facilitates the course with
  // no live group of it yet, through a standing on a live run of it. Asked
  // after the three, so it never narrows one, and minted with no groups, so a
  // page drawn for it has no register, no group and nobody's name.
  test("the fourth door: a standing, asked last, through the bars that stand, handed no groups", () => {
    const code = FILES.get(ACCESS).code;
    assert.match(
      code,
      /if \(await leadsOnCourse\(db, user, courseId\)\) return mintReader\(courseId, course\.title, "lead"\);\s*if \(await standsOnCourse\(db, user, courseId\)\) return mintReader\(courseId, course\.title, "standing"\);\s*return null;\s*\}/,
    );
    assert.equal([...code.matchAll(/\bmintReader\(courseId, course\.title, "standing"/g)].length, 1, "the standing's door is minted somewhere else, or handed groups");
    const door = FILES.get("lib/courses/facilitating/noGroup.ts").code;
    for (const bar of [
      /standing\.role === "facilitator"/,
      /standingHolds\(standing\)/,
      /isNamedWithStanding\(user, "courseFacilitating\.uid", standing\.uid\)/,
      // CHANGED ON PURPOSE: the run is held to the menu's own rule (there,
      // not being destroyed, not archived, neither a draft nor completed nor
      // cancelled), so this door and the menu's Facilitator guide open and
      // shut together. Was: a run there and not being destroyed, alone.
      /if \(!raw\) continue;/,
      /runCountsForMenu\(\{ status: run\.status, archived: run\.archived, destroying: raw\.destroying === true, courseId: run\.courseId \}\)/,
      /held\.run\.courseId === courseId/,
    ]) {
      assert.match(door, bar, String(bar));
    }
    // The run's course is the run's own, read by its id: never the standing's.
    assert.doesNotMatch(door, /standing\.courseId/);
    // Through it, the pages read no group: `groupsOfReader` hands it none.
    const rows = FILES.get("lib/courses/facilitatorGuide/weekRows.ts").code;
    assert.match(rows, /if \(reader\.as === "facilitator"\) return reader\.groups \?\? \[\];\s*if \(reader\.as === "admin"\) return ownGroupsOnCourse\(db, user, reader\.courseId\)\.catch\(\(\) => \[\]\);\s*return \[\];/);
  });

  // A course-wide place is shared by every run of the course, so through the
  // loader it is an admin's alone. The store asks the writer on every read
  // and write that takes one, first; every route that takes a writer asks it
  // before its first read of the store; and every writer the store takes is
  // asked about the place it is handed, so a new one cannot skip it.
  test("a writer reaches only the places it loads: the store asks, first, in every function that takes one, and so does every route that takes one", () => {
    const store = FILES.get(STORE).code;
    const takesWriter = [...store.matchAll(/export async function (\w+)\(db: Firestore, writer: GuideWriter[^{]*\{([\s\S]*?)\n\}/g)];
    assert.deepEqual(takesWriter.map((match) => match[1]).sort(), ["readCourseDocumentsLoaded", "readGuideSlot", "saveGuideSlot"]);
    for (const [, name, body] of takesWriter) {
      const asks = body.search(/\bholdToWriter\(writer, /);
      const touches = body.search(/\breadSlot\(|\bguideCollection\(/);
      assert.ok(asks >= 0, `${name} does not ask writerLoads of its place`);
      assert.ok(touches > asks, `${name} touches the guide before it asks writerLoads`);
    }
    assert.match(store, /function holdToWriter\(writer: GuideWriter, slot: GuideSlot\): void \{\s*if \(!writerLoads\(writer, slot\)\) throw /);
    const routes = [...FILES].filter(([path, { code }]) => isEntry(path) && path.includes("/api/") && /\bfacilitatorGuideWriter\(/.test(code));
    assert.deepEqual(routes.map(([path]) => path), ["app/api/courses/[courseId]/facilitator-guide/[slot]/route.ts"]);
    for (const [path, { code }] of routes) {
      const asks = code.indexOf("if (!writerLoads(writer, place)) return forbidden();");
      assert.ok(asks > 0, `${path} does not refuse a place its writer does not load`);
      for (const read of code.matchAll(/\b(?:readGuideSlot|saveGuideSlot|readCourseDocumentsLoaded)\(db,/g)) assert.ok(read.index > asks, `${path} reads the store before it asks writerLoads`);
      // The refusal is the one every caller the gate refuses is given.
      assert.match(code, /if \(!writer\) return actor\.role === "admin" \? badRequest\("That isn’t a course\."\) : forbidden\(\);/);
    }
  });
});

// ---------------------------------------------------------------------------
// 2b. What the facilitators' door hands back beside the proof
// ---------------------------------------------------------------------------

describe("2b. the facilitators' door hands back the caller's own groups as named fields, never a link", () => {
  const NEXT = "lib/courses/facilitatorGuide/nextSession.ts";

  test("the groups are projected in one place, field by field, and the projection names no link, room or person", () => {
    const access = FILES.get(ACCESS).code;
    // The door reads the caller's own groups, live and standing, and admits on there being one.
    assert.match(access, /const groups = await ownGroupsOnCourse\(db, user, courseId\);\s*if \(groups\.length > 0\) return mintReader\(courseId, course\.title, "facilitator", groups\);/);
    // Each group handed back goes through the projection, never as the document read.
    assert.match(access, /return guideGroupOf\(normalizeCourseRun\(runId, raw\), group\);/);
    assert.match(access, /own\.push\(projected\(runId, raw, group\)\);/);
    const next = FILES.get(NEXT).code;
    const body = /export function guideGroupOf\([^)]*\): GuideGroup \{([\s\S]*?)\n\}/.exec(next);
    assert.ok(body, "the scan no longer finds the projection");
    assert.doesNotMatch(body[1], /meetingUrl|location|notes|facilitatorUids|\.\.\.(?:group|session)\b/);
    for (const field of ["groupId", "runId", "name", "weekCount", "sessions", "weekNumber", "sessionKey", "dateKey", "startTimeLocal", "startsAt", "endsAt", "cancelled"]) {
      assert.match(body[1], new RegExp(`\\b${field}\\b`), field);
    }
  });

  test("a week's theme is resolved by the one week overlay, never a second rule", () => {
    const rows = FILES.get("lib/courses/facilitatorGuide/weekRows.ts").code;
    assert.match(rows, /const weeks = await resolveWeekDocs\(db, themeGroup\.runId, themeGroup\.groupId\);/);
    assert.match(rows, /if \(!week\.published\) return \[\];/);
    assert.doesNotMatch(rows, /\.collection\(\s*["']weeks["']\s*\)/, "weekRows.ts reads a week's documents itself instead of through resolveWeekDocs");
  });

  test("nothing in the browser reaches the projection or the pages' reads of what is not loaded", () => {
    const offenders = [...FILES]
      .filter(([path, { client }]) => client && (reach(path).has(NEXT) || reach(path).has("lib/courses/facilitatorGuide/weekRows.ts")))
      .map(([path]) => path);
    assert.deepEqual(offenders, []);
  });
});

// ---------------------------------------------------------------------------
// 3. No week carries it
// ---------------------------------------------------------------------------

/** The guide's modules a writer of weeks must never reach: everything of it but the refusal. */
const GUIDE_MODULES = [...FILES.keys()].filter(
  (path) => (path.startsWith("lib/courses/facilitatorGuide/") || path.startsWith("features/courses/facilitatorGuide/") || path === RECORD) && path !== RECOGNISE,
);

/** A file that writes a week's document: a run's, a course's, a template's or a group's copy. */
function writesWeeks(code) {
  const namesWeeks = /\.collection\(\s*["']weeks["']\s*\)|["']weeks["']\s*,\s*\w+\s*\)|\/weeks\/\$\{|\bweekDocRef\(/.test(code);
  const writes = /\.(?:set|update|create)\(|\bsetDoc\(|\bupdateDoc\(|\bwriteBatch\(|\.batch\(\)/.test(code);
  return namesWeeks && writes;
}

/**
 * Writers of weeks that may reach the guide, and why that carries nothing of
 * it into a week.
 */
const DELETES_BOTH = {
  "lib/firestore/courseDeletion.ts":
    "the destroy engine deletes a run's weeks and, with a course, the course's guide: it writes nothing of either into the other, and reads nothing a guide document says",
  "app/api/courses/runs/[runId]/allocation/route.ts":
    "the allocation board's read, which writes no week (the scan reads a map's set beside its read of each group's forked weeks as a write) and reaches the guide only through Publish's plan, which reads which weeks of the guide are loaded and nothing they say",
};

describe("3. no week ever carries facilitator material", () => {
  const writers = [...FILES].filter(([, { code }]) => writesWeeks(code)).map(([path]) => path);

  test("the scan finds the writers of weeks", () => {
    for (const path of [
      // The one save every change to a run's week's blocks goes through: the
      // paste route, an edit in place and a restore all call it.
      "lib/courses/weekEdit/save.ts",
      "features/courses/courseMutations.ts",
      "app/api/courses/runs/[runId]/clone-weeks/route.ts",
    ]) {
      assert.ok(writers.includes(path), `the scan no longer sees ${path} write a week`);
    }
    for (const route of [
      "app/api/courses/runs/[runId]/weeks/[weekId]/blocks/route.ts",
      "app/api/courses/runs/[runId]/weeks/[weekId]/blocks/[blockId]/route.ts",
      "app/api/courses/runs/[runId]/weeks/[weekId]/history/[saveId]/restore/route.ts",
    ]) {
      assert.ok(reach(route).has("lib/courses/weekEdit/save.ts"), `${route} no longer saves through the one save`);
    }
    assert.ok(GUIDE_MODULES.includes(STORE) && GUIDE_MODULES.includes(RECORD) && !GUIDE_MODULES.includes(RECOGNISE));
  });

  test("no writer of weeks reaches the guide, beyond the module that refuses it", () => {
    const offenders = [];
    for (const path of writers) {
      if (Object.hasOwn(DELETES_BOTH, path)) continue;
      for (const reached of reach(path)) if (GUIDE_MODULES.includes(reached)) offenders.push(`${path} reaches ${reached}`);
    }
    for (const [path, why] of Object.entries(DELETES_BOTH)) {
      assert.ok(writers.includes(path), `${path} is listed and no longer writes a week`);
      assert.ok(why.length > 60, `${path} needs its reason written down`);
      assert.doesNotMatch(FILES.get(path).code, READS, `${path} reads a guide document`);
    }
    assert.deepEqual(offenders, [], "a file that writes a week's document reaches the facilitator guide: anyone signed in can read a week");
    // The week loader does reach the refusal, which is how it refuses, and so
    // does the edit in place, which asks it of every field of Markdown.
    assert.ok(reach("app/api/courses/runs/[runId]/weeks/[weekId]/blocks/route.ts").has(RECOGNISE));
    assert.ok(reach("app/api/courses/runs/[runId]/weeks/[weekId]/blocks/[blockId]/route.ts").has(RECOGNISE));
  });

  test("a week's document has no field for it", () => {
    const courses = FILES.get("lib/firestore/courses.ts").code;
    const type = /export type CourseWeekDoc = \{([\s\S]*?)\n\};/.exec(courses);
    assert.ok(type, "CourseWeekDoc is no longer a type literal");
    const fields = [...type[1].matchAll(/^\s{2}(\w+)\??:/gm)].map((match) => match[1]);
    assert.ok(fields.includes("blocks") && fields.includes("published"), "the scan no longer reads the week's fields");
    assert.deepEqual(fields.filter((field) => /facilitat|sessionPlan|weekNotes|answerKey|printable|guide$/i.test(field)), []);
  });

  test("the week loader refuses it before anything can be saved", () => {
    const paste = FILES.get("lib/courses/weekBlocks/paste.ts").code;
    assert.match(paste, /const material = facilitatorMaterialIn\(input\.markdown\);\s*if \(material\) problems\.unshift\(material\);/);
    const route = FILES.get("app/api/courses/runs/[runId]/weeks/[weekId]/blocks/route.ts").code;
    assert.match(route, /if \(read\.problems\.length > 0\) return badRequest\(read\.problems\[0\], answer\);/);
    // The route writes nothing itself: its one write is the call to the one
    // save (the save onto a week's page, and the first save that makes the
    // page, both inside it), and that call comes after the refusal.
    const refusal = route.indexOf("read.problems.length > 0");
    const writes = [...route.matchAll(/\.(?:update|create|set)\(/g)].map((match) => match.index);
    const saves = [...route.matchAll(/\bsaveWeekBlocks\(/g)].map((match) => match.index);
    assert.deepEqual(writes, [], "the week loader writes a week itself, beside the one save");
    assert.ok(refusal > 0 && saves.length === 1, "the scan no longer sees the week loader's refusal and its save");
    for (const at of saves) assert.ok(refusal < at, "the week loader saves before it refuses");
    // The save writes the week's page (an update, and a create for a week's first save) and nothing else of a week.
    const save = FILES.get("lib/courses/weekEdit/save.ts").code;
    assert.match(save, /if \(weekSnap\.exists\) tx\.update\(weekRef, written\);\s*else tx\.create\(weekRef, \{ \.\.\.emptyWeekFields\(input\.weekNumber\), \.\.\.written \}\);/);
    // An edit in place asks the paste's refusal of every field of Markdown it reads.
    const edit = FILES.get("lib/courses/weekEdit/model.ts").code;
    assert.equal([...edit.matchAll(/const material = facilitatorMaterialIn\(markdown\);\s*if \(material\) return \{ ok: false, error: material \};/g)].length, 2);
  });
});

// ---------------------------------------------------------------------------
// 4. The rules
// ---------------------------------------------------------------------------

describe("4. firestore.rules shuts the collection to every browser", () => {
  test("a block of its own, refusing every read and write", () => {
    const rules = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8");
    assert.match(rules, /match \/courseFacilitatorGuide\/\{docId\} \{\s*allow read, write: if false;\s*\}/);
  });
});

// ---------------------------------------------------------------------------
// The scanner's own reading, on synthetic code
// ---------------------------------------------------------------------------

test("the scanner reads what it claims to", () => {
  assert.equal(writesWeeks('db.collection("courseRuns").doc(r).collection("weeks").doc(w).update({ blocks })'), true);
  assert.equal(writesWeeks('await setDoc(doc(db, "courseRuns", runId, "weeks", weekId), data)'), true);
  assert.equal(writesWeeks('db.collection("courseRuns").doc(r).collection("weeks").get()'), false);
  assert.equal(writesWeeks('db.collection("courses").doc(c).update({ title })'), false);
  assert.match('return { courseId, loads } as GuideWriter;', /\bas\s+Guide(?:Reader|Writer)\b/);
  assert.equal(READS.test("const index = await readGuideIndex(db, reader);"), true);
  assert.equal(READS.test("courseGuideRefs(db, courseId)"), false);
});
