/**
 * A COURSE THAT TAKES ITS OWN APPLICATIONS IS TOLD ITS CERTIFICATE'S RULE
 * COMES WITH ITS OFFER, AND NEVER THE OLDER COMBINED FORM'S FIXED SENTENCE
 * (run via `npm test`).
 *
 * Held:
 *
 *  1. THE LINE, "The certificate’s rule comes with your offer.", is written in
 *     one file and read by exactly two: the course page's Apply block (once, at
 *     the top, beside the facts about applying, while the intake can be applied
 *     to now or is announced) and the apply screen (under the lede of the
 *     screen it opens on, and on Check and send). A closed intake, a sent
 *     application and an intake by invitation draw none of it, and no page of
 *     the older combined form reads it.
 *  2. WHAT A CERTIFICATE NEEDS is worked out by one function
 *     (`certificateNeedsFor`), which says nothing for a run that an intake
 *     names, whatever number is stored. The walk below finds every builder of
 *     the sentence, every caller of that function and every reader of the
 *     stored number, against a registry with a reason each, both ways, with a
 *     red case.
 *  3. Through the real run home route: somebody holding a place on a run that
 *     an intake names, with a number stored, is told nothing; the same person
 *     on a combined form's run is told the sentence, as before.
 *  4. The Setup tab and the rule's route serve no per-course term: as the
 *     intake's lead and as an admin, no card is drawn and a save is refused
 *     with nothing written.
 *  5. AN INTAKE'S OWN SENTENCE ("To earn the certificate, …") is written in
 *     one file and built by one function (`certificateRuleSentence` in
 *     `src/lib/courses/certificateRule/words.ts`), whose callers are in a
 *     registry with a reason each, both ways, with a red case. Its readers of
 *     the stored rule are in the registry of section 2.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

/** Every .ts and .tsx file under src, as repository paths. */
function sourceFiles(dir = join(ROOT, "src")) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(relative(ROOT, path).split("\\").join("/"));
  }
  return out.sort();
}

/** The source with its comments taken out, so a name said in a comment is not a call. */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** The files among `sources` (path to text) whose code matches `pattern`. */
function filesMatching(sources, pattern) {
  return [...sources].filter(([, text]) => pattern.test(code(text))).map(([path]) => path).sort();
}

/** Each way a found set and a registry differ, in words. */
function differences(found, registry, what) {
  const problems = [];
  for (const path of found) if (!registry.has(path)) problems.push(`${path} ${what} and is not in the registry`);
  for (const path of registry.keys()) if (!found.includes(path)) problems.push(`${path} is in the registry and no longer ${what}`);
  for (const [path, why] of registry) if (typeof why !== "string" || why.trim().length < 20) problems.push(`${path} has no reason`);
  return problems;
}

const SOURCES = new Map(sourceFiles().map((path) => [path, read(path)]));

const loader = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const words = await loader.loadTs("lib/applications/intakes/certificateRuleWords.ts");
const apply = await loader.loadTs("features/courses/perCourse/applyState.ts");
const LINE = "The certificate’s rule comes with your offer.";

globalThis.__certificateLineH = createElement;
const rendering = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ...["./apply.module.css", "./Chip.module.css", "@/features/programmes/programme.module.css"].map((name) => [name, "export default new Proxy({}, { get: (_, key) => String(key) });"]),
    ["next/link", 'export default function Link({ href, children, ...rest }) { return globalThis.__certificateLineH("a", { href, ...rest }, children); }'],
  ]),
});
const ApplyBlock = (await rendering.loadTs("features/courses/perCourse/ApplyBlock.tsx")).default;

// ---------------------------------------------------------------------------
// 1. The line
// ---------------------------------------------------------------------------

/** Who reads the line, and why. Checked both ways. */
const LINE_READERS = new Map([
  ["src/features/courses/perCourse/applyState.ts", "the course page's Apply block: one more line of the facts about applying, while the intake can be applied to or is announced"],
  ["src/features/applications/applyIntake/IntakeApply.tsx", "the apply screen: under the lede of the screen it opens on, and on Check and send"],
]);

describe("1. the line, in one place, on the two pages of a course that takes its own applications", () => {
  test("the words are the owner's, exactly, and written in one file", () => {
    assert.equal(words.CERTIFICATE_RULE_COMES_WITH_OFFER, LINE);
    const holding = [...SOURCES].filter(([, text]) => text.includes(LINE) || text.includes("rule comes with your offer")).map(([path]) => path);
    assert.deepEqual(holding, ["src/lib/applications/intakes/certificateRuleWords.ts"]);
  });

  test("exactly the registered files read it, and none of the older combined form's pages", () => {
    const found = filesMatching(SOURCES, /\bCERTIFICATE_RULE_COMES_WITH_OFFER\b/).filter((path) => path !== "src/lib/applications/intakes/certificateRuleWords.ts");
    assert.deepEqual(differences(found, LINE_READERS, "reads the line"), []);
    for (const page of [
      "src/app/(public)/courses/[courseId]/page.tsx",
      "src/app/(public)/courses/[courseId]/apply/page.tsx",
      "src/app/(public)/apply/[roundId]/page.tsx",
      "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx",
    ]) {
      assert.doesNotMatch(read(page), /certificateRuleWords|CERTIFICATE_RULE/, `${page} says the line`);
    }
  });

  test("the red case: a page that types the sentence itself, or reads it unregistered, is found", () => {
    const stray = new Map([...SOURCES, ["src/features/somewhere/Stray.tsx", `import { CERTIFICATE_RULE_COMES_WITH_OFFER } from "x";\nexport const a = CERTIFICATE_RULE_COMES_WITH_OFFER;`]]);
    const found = filesMatching(stray, /\bCERTIFICATE_RULE_COMES_WITH_OFFER\b/).filter((path) => path !== "src/lib/applications/intakes/certificateRuleWords.ts");
    assert.deepEqual(differences(found, LINE_READERS, "reads the line"), ["src/features/somewhere/Stray.tsx reads the line and is not in the registry"]);
    const gone = new Map(LINE_READERS);
    gone.set("src/features/elsewhere/Gone.tsx", "a reader that no longer reads the line, for the red case");
    assert.deepEqual(differences(found.filter((path) => path !== "src/features/somewhere/Stray.tsx"), gone, "reads the line"), [
      "src/features/elsewhere/Gone.tsx is in the registry and no longer reads the line",
    ]);
  });

  const base = { termId: "t", intakeId: "i", courseId: "c", opensAt: new Date("2031-03-01T12:00:00Z"), applyBy: new Date("2031-03-20T12:00:00Z"), resultsBy: null, mine: null };
  const view = (over) => apply.applyView({ ...base, ...over });

  test("the Apply block carries it while the intake can be applied to now or is announced, and never once closed, sent or by invitation", () => {
    for (const stage of ["open", "past-apply-by", "not-open"]) assert.equal(view({ stage }).ruleLine, LINE, stage);
    assert.equal(view({ stage: "open", mine: { stage: "started", sectionsDone: 1, sectionsTotal: 4, sentAt: null } }).ruleLine, LINE, "started");
    assert.equal(view({ stage: "closed" }).ruleLine, null);
    assert.equal(view({ stage: "open", mine: { stage: "sent", sectionsDone: 4, sectionsTotal: 4, sentAt: null } }).ruleLine, null);
    assert.equal(view({ stage: "invitation" }).ruleLine, undefined, "an intake by invitation has no Apply block of facts at all");
  });

  const html = (props) => renderToStaticMarkup(createElement(ApplyBlock, props));
  const count = (markup) => markup.split(LINE).length - 1;

  test("on the course page it is drawn once, at the top beside the facts, as one more of their lines; not at the foot, not in the phone's bar", () => {
    const open = view({ stage: "open" });
    const top = html({ view: open, placement: "hero" });
    assert.equal(count(top), 1);
    assert.match(top, new RegExp(`<p class="line">${LINE}</p>`));
    assert.equal(count(html({ view: open, placement: "foot", courseName: "A course" })), 0);
    assert.equal(count(html({ view: open, placement: "bar", courseName: "A course" })), 0);
    assert.equal(count(html({ view: view({ stage: "closed" }), placement: "hero" })), 0);
    assert.equal(count(html({ view: view({ stage: "invitation" }), placement: "hero" })), 0);
    // The page draws the top block in its two branches (applying, and by invitation, which has no line), and nowhere else at the top.
    const page = read("src/features/courses/perCourse/PerCoursePage.tsx");
    assert.equal(page.split('placement="hero"').length - 1, 2);
  });

  test("on the apply screen: under the lede of the screen it opens on, and on Check and send, so once when it opens there", () => {
    const screen = code(read("src/features/applications/applyIntake/IntakeApply.tsx"));
    assert.equal(screen.split("{CERTIFICATE_RULE_COMES_WITH_OFFER}").length - 1, 2);
    assert.match(screen, /const \[openedOn\] = useState\(at\);/);
    assert.match(screen, /\{at === openedOn && current\?\.kind !== "check" \? <p className=\{form\.help\}>\{CERTIFICATE_RULE_COMES_WITH_OFFER\}<\/p> : null\}/);
    // The second is inside Check and send's own body, before its access box.
    const check = screen.slice(screen.indexOf('current?.kind === "check"'), screen.indexOf("const isLast"));
    assert.match(check, /<p className=\{form\.help\}>\{CERTIFICATE_RULE_COMES_WITH_OFFER\}<\/p>\s*<AccessRequirementsBox/);
  });
});

// ---------------------------------------------------------------------------
// 2. One function says what a certificate needs
// ---------------------------------------------------------------------------

/** Who calls the one function, and why: each passes whether an intake names the run. */
const NEEDS_CALLERS = new Map([
  ["src/app/api/courses/runs/[runId]/overview/route.ts", "the run home's answer, which every page of somebody taking part draws the sentence from (`certificateNeeds`)"],
  ["src/lib/scheduler/jobs/weekReminders.ts", "the reminder before a session, which says the sentence the person's programme page says"],
]);

/** Every reader of the stored number besides the function's two callers, and why it is left as it is. */
const RULE_READERS = new Map([
  ["src/lib/courses/finishing/record.ts", "where the rule is read (`readFinishRule`, `readFinishing`) and a member's own finished record is worked out"],
  ["src/lib/courses/finishing/whoFinished.ts", "the lead's list of who finished, for the lead and admins; says no sentence to anybody taking part"],
  ["src/lib/applications/handover/finishingAct.ts", "the one writer: the Setup tab's save and the lead's switches, behind the lead's and admins' gate"],
  ["src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/setup/page.tsx", "the Setup tab's card, for the lead and admins of a combined form's programme; a per-course term is no programme here"],
  ["src/lib/courses/certificates/send.ts", "certificates at the end, sent to who finished; says no sentence of what a certificate needs"],
  ["src/lib/kairos/file.ts", "the funder's file of who finished, for admins; says no sentence to anybody taking part"],
  ["src/lib/surveys/kairosReportLoad.ts", "the funder's report, for admins; says no sentence to anybody taking part"],
  ["src/lib/surveys/term/load.ts", "the term's survey report, for staff; says no sentence to anybody taking part"],
  ["src/lib/firestore/accountDeletion.ts", "a deletion takes the person's decisions out; reads no number to say"],
  ["src/lib/firestore/courseDeletion.ts", "a run's cascade counts and drains the collection; reads no number to say"],
  ["src/lib/courses/certificateRule/model.ts", "an intake's rule: its id is the run's own, as the combined form's rule's is, and it is a kind of its own that no reader here reads as a number"],
  ["src/lib/courses/certificateRule/write.ts", "the one writer of an intake's rule, a kind of its own at the run's id; it refuses to write over the combined form's rule and reads no number of it"],
  ["src/lib/courses/certificateRule/read.ts", "the readers of an intake's rule and of where people stand against it, called only behind a page's or a route's own gate; a combined form's rule reads as none there"],
]);

describe("2. one function says what a certificate needs, and says nothing on a run an intake names", () => {
  test("the sentence is built by the one function alone", () => {
    const builders = filesMatching(SOURCES, /\bcertificateNeedsWords\(/).filter((path) => path !== "src/lib/courses/finishing/words.ts");
    assert.deepEqual(builders, ["src/lib/courses/finishing/needs.ts"]);
  });

  test("every caller of the function is registered, and passes whether an intake names the run", () => {
    const callers = filesMatching(SOURCES, /\bcertificateNeedsFor\(/).filter((path) => path !== "src/lib/courses/finishing/needs.ts");
    assert.deepEqual(differences(callers, NEEDS_CALLERS, "calls certificateNeedsFor"), []);
    for (const path of callers) {
      const call = code(SOURCES.get(path)).split("certificateNeedsFor({")[1] ?? "";
      assert.match(call.slice(0, 400), /\bperCourse:/, `${path} does not say whether an intake names the run`);
    }
  });

  test("every reader of the stored number is registered with a reason, both ways", () => {
    const readers = filesMatching(SOURCES, /\b(?:readFinishRule|readFinishing|finishRuleId|normalizeFinishRule)\(|\bFINISHING_COLLECTION\b/).filter(
      (path) => path !== "src/lib/courses/finishing/model.ts" && !NEEDS_CALLERS.has(path),
    );
    assert.deepEqual(differences(readers, RULE_READERS, "reads the stored rule"), []);
  });

  test("no page or component works the sentence out itself: the seven places take it from the run home's answer", () => {
    const drawers = [...SOURCES.keys()].filter((path) => /^src\/(features|app)\//.test(path) && !path.startsWith("src/app/api/"));
    for (const path of drawers) {
      assert.doesNotMatch(code(SOURCES.get(path)), /finishing\/needs|\bcertificateNeedsWords\b|\bcertificateNeedsFor\b/, path);
    }
    for (const path of [
      "src/features/courses/RunHomeView.tsx",
      "src/features/courses/excused/AskForm.tsx",
      "src/features/courses/excused/ExcuseSheet.tsx",
      "src/features/courses/excused/LastSessionCard.tsx",
      "src/features/courses/excused/TicketExcuse.tsx",
      "src/features/courses/timeAnswer/TimeAnswerCard.tsx",
      "src/features/courses/weekly/ProgrammeEnd.tsx",
    ]) {
      assert.match(read(path), /certificateNeeds/, `${path} no longer draws what a certificate needs`);
    }
  });

  test("the red case: a new reader, a new caller without the answer, and a second builder are each found", () => {
    const stray = new Map([
      ...SOURCES,
      ["src/lib/somewhere/newReader.ts", "export const x = (db) => readFinishRule(db, 'r');"],
      ["src/lib/somewhere/newCaller.ts", "export const y = () => certificateNeedsFor({ rule: null, run: null });"],
      ["src/lib/somewhere/newBuilder.ts", "export const z = () => certificateNeedsWords({ atLeast: 1 });"],
    ]);
    const readers = filesMatching(stray, /\b(?:readFinishRule|readFinishing|finishRuleId|normalizeFinishRule)\(|\bFINISHING_COLLECTION\b/).filter(
      (path) => path !== "src/lib/courses/finishing/model.ts" && !NEEDS_CALLERS.has(path) && path !== "src/lib/somewhere/newCaller.ts",
    );
    assert.deepEqual(differences(readers, RULE_READERS, "reads the stored rule"), ["src/lib/somewhere/newReader.ts reads the stored rule and is not in the registry"]);
    const callers = filesMatching(stray, /\bcertificateNeedsFor\(/).filter((path) => path !== "src/lib/courses/finishing/needs.ts");
    assert.deepEqual(differences(callers, NEEDS_CALLERS, "calls certificateNeedsFor"), ["src/lib/somewhere/newCaller.ts calls certificateNeedsFor and is not in the registry"]);
    assert.doesNotMatch((code(stray.get("src/lib/somewhere/newCaller.ts")).split("certificateNeedsFor({")[1] ?? "").slice(0, 400), /\bperCourse:/);
    assert.deepEqual(filesMatching(stray, /\bcertificateNeedsWords\(/).filter((path) => path !== "src/lib/courses/finishing/words.ts"), [
      "src/lib/courses/finishing/needs.ts",
      "src/lib/somewhere/newBuilder.ts",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 3. Through the real run home route
// ---------------------------------------------------------------------------

const finish = await import("./lib/finishWorld.mjs");
const perCourse = await import("./lib/perCourseTermWorld.mjs");
const EXCUSED = " A session you’re excused from doesn’t count as coming.";
const MID = new Date("2026-11-17T12:00:00Z");

describe("3. somebody holding a place, with a number stored", () => {
  test("on a run an intake names, none of the seven places is told the sentence; on a combined form's run, all as before", async () => {
    mock.timers.enable({ apis: ["Date"], now: MID });
    try {
      const made = await finish.makeFinishWorld("__certificateNeedsOneFunction");
      const { world, reset, ask } = made;
      const needs = (who) => ask.overview(who).then((answer) => answer.body.certificateNeeds);
      reset();
      world.db.seed(finish.rulePath, finish.RULE(4));
      // The combined form's run: the sentence, exactly as its own suite holds it.
      assert.equal(await needs("amara"), `To get your certificate you need to come to at least 4 of your group’s 6 sessions.${EXCUSED}`);
      // The same run named by an intake of a per-course term instead: nothing, with the number still stored.
      world.db.seed(
        `admissionRounds/${finish.ROUND}`,
        perCourse.termDoc({ programmeIds: [finish.AGI], programmes: { [finish.AGI]: perCourse.intakeEntry({ runId: finish.RUN.agi, courseId: finish.COURSE.agi }) } }),
      );
      const answer = await ask.overview("amara");
      assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
      assert.equal(answer.body.certificateNeeds, null);
      assert.ok(world.db.read(finish.rulePath), "the stored number is left as it is");
    } finally {
      mock.timers.reset();
    }
  });

  test("an admin holding a learner's place, read as staff and not as a participant: on a run an intake names, nothing; on a combined form's run, the sentence", async () => {
    mock.timers.enable({ apis: ["Date"], now: MID });
    try {
      const made = await finish.makeFinishWorld("__certificateNeedsAdminPlace");
      const { world, reset, ask } = made;
      reset();
      world.db.seed(finish.rulePath, finish.RULE(4));
      world.db.seed(`courseEnrolments/${finish.RUN.agi}__zach`, { ...world.db.read(`courseEnrolments/${finish.RUN.agi}__amara`), uid: "zach" });
      const before = await ask.overview("zach");
      assert.equal(before.status, 200, JSON.stringify(before.body).slice(0, 300));
      assert.equal(before.body.certificateNeeds, `To get your certificate you need to come to at least 4 of your group’s 6 sessions.${EXCUSED}`);
      world.db.seed(
        `admissionRounds/${finish.ROUND}`,
        perCourse.termDoc({ programmeIds: [finish.AGI], programmes: { [finish.AGI]: perCourse.intakeEntry({ runId: finish.RUN.agi, courseId: finish.COURSE.agi }) } }),
      );
      const answer = await ask.overview("zach");
      assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
      assert.equal(answer.body.certificateNeeds, null);
    } finally {
      mock.timers.reset();
    }
  });

  test("the function itself: a rule stored, and a run an intake names, says nothing; the same facts on a combined form's run say the sentence", async () => {
    const needsLib = await loader.loadTs("lib/courses/finishing/needs.ts");
    const run = { id: "run-x", startDate: "2031-01-06", weekPlan: [], sessionTemplate: null };
    const input = {
      rule: { runId: "run-x", atLeast: 3, setAt: new Date() },
      run,
      group: null,
      enrolment: { role: "learner", status: "active", joinedWeekNumber: 1, groupId: null },
      facilitates: false,
      incubator: false,
    };
    assert.equal(needsLib.certificateNeedsFor({ ...input, perCourse: true }), null);
    assert.equal(needsLib.certificateNeedsFor({ ...input, perCourse: false }), `To get your certificate you need to come to at least 3 sessions.${EXCUSED}`);
  });
});

// ---------------------------------------------------------------------------
// 4. The Setup tab and the rule's route
// ---------------------------------------------------------------------------

describe("4. the number is not offered for a course that takes its own applications", () => {
  test("as the intake's lead and as an admin: the Setup tab is not drawn for it, and a save of the rule is refused with nothing written", async () => {
    const { makeWorld } = await import("./lib/handoverWorld.mjs");
    const made = makeWorld("__certificateNeedsSetup");
    made.reset(perCourse.termSeed());
    const route = await made.formRoute("programmes", "[programmeId]", "finishing", "rule");
    const before = JSON.stringify(made.everything());
    for (const who of ["tess", "zach"]) {
      const answer = await made.call(who, route.PUT, { roundId: perCourse.TERM, programmeId: perCourse.INTAKE }, { body: { atLeast: 3 } });
      assert.equal(answer.status, 404, who);
      assert.equal(answer.body.error, "That programme is not on this form.", who);
    }
    assert.equal(JSON.stringify(made.everything()), before, "nothing written");
    // The Setup tab reads its programme through the combined form's own loader, so a per-course term is no programme there.
    const setup = read("src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/setup/page.tsx");
    assert.match(setup, /if \(!outcome \|\| outcome\.status === "none"\) return <NoProgrammeHere roundId=\{roundId\} \/>;/);
    const load = await made.lib("applications", "editor", "load.ts");
    for (const who of ["tess", "zach"]) {
      assert.deepEqual(await load.loadSetup(made.world.db, made.sessionOf(who), perCourse.TERM, perCourse.INTAKE), { status: "none" }, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. An intake's own sentence
// ---------------------------------------------------------------------------

const SENTENCE_HOME = "src/lib/courses/certificateRule/words.ts";

/** Who builds an intake's sentence through its one function, and why. Checked both ways. */
const SENTENCE_CALLERS = new Map([
  ["src/lib/courses/certificateRule/write.ts", "the one writer: the words are built at the save and stored with the rule, so what people were told stays what they were told"],
]);

describe("5. an intake's sentence is built by its one function, in one file", () => {
  test("the frame's first words are written in the one file alone", () => {
    const holding = [...SOURCES].filter(([, text]) => /To earn the certificate/.test(text)).map(([path]) => path);
    assert.deepEqual(holding, [SENTENCE_HOME]);
  });

  test("every caller of the one function is registered with a reason, both ways", () => {
    const callers = filesMatching(SOURCES, /\bcertificateRuleSentence\(/).filter((path) => path !== SENTENCE_HOME);
    assert.deepEqual(differences(callers, SENTENCE_CALLERS, "builds an intake's sentence"), []);
  });

  test("the red case: a page that types the frame, and an unregistered caller, are each found", () => {
    const stray = new Map([
      ...SOURCES,
      ["src/features/somewhere/Typed.tsx", "export const a = `To earn the certificate, come to ${n} sessions.`;"],
      ["src/lib/somewhere/newCaller.ts", "export const b = (facts) => certificateRuleSentence(facts);"],
    ]);
    assert.deepEqual(
      [...stray].filter(([, text]) => /To earn the certificate/.test(text)).map(([path]) => path).sort(),
      ["src/features/somewhere/Typed.tsx", SENTENCE_HOME].sort(),
    );
    const callers = filesMatching(stray, /\bcertificateRuleSentence\(/).filter((path) => path !== SENTENCE_HOME);
    assert.deepEqual(differences(callers, SENTENCE_CALLERS, "builds an intake's sentence"), ["src/lib/somewhere/newCaller.ts builds an intake's sentence and is not in the registry"]);
    const gone = new Map([...SENTENCE_CALLERS, ["src/lib/elsewhere/gone.ts", "a caller that no longer builds the sentence, for the red case"]]);
    assert.deepEqual(differences(filesMatching(SOURCES, /\bcertificateRuleSentence\(/).filter((path) => path !== SENTENCE_HOME), gone, "builds an intake's sentence"), [
      "src/lib/elsewhere/gone.ts is in the registry and no longer builds an intake's sentence",
    ]);
  });
});
