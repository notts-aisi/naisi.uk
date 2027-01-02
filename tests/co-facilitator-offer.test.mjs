/**
 * THE CO-FACILITATOR OFFER (run via `npm test`): the third outcome of an
 * application to facilitate, the person's own answer, and putting a
 * co-facilitator back to a participant.
 *
 *   POST …/programmes/[programmeId]/facilitators/applications/[uid]/decide   { decision: "co-facilitator", answerBy }
 *   POST …/intakes/[intakeId]/facilitate/answer                               { answer: "yes" | "participant" }
 *   POST …/programmes/[programmeId]/facilitators/co-facilitators/[uid]/put-back  { note }
 *
 * THE WORLD is the shared intake world (Tess leads the intake, Lloyd reviews
 * it, Nadia leads the term's other intake), its run, and sent applications to
 * facilitate it from Rowan, Sefa and Juno (names of this suite's own). The
 * shared world's admin persona is the admin; Claudia facilitates an Autumn
 * group; Nell is a member on nothing. Every press goes through the real
 * routes and writers; the mail door records what it is handed and sends
 * nothing.
 *
 * Held:
 *
 *  1. The offer: who may; its email's test first; a day to answer by; the
 *     record written and nothing else; one email in the owner's words with
 *     two buttons to the person's own page; the places line; each refusal of
 *     who may be offered it, writing nothing; past the places set, a question
 *     answered with a yes; a lead's second place refused.
 *  2. The answer: yes and participant, with a place and without, the place
 *     written as a place given by hand, the standing, one email; a second
 *     answer; somebody else; a view-as session; after the day; their page.
 * 2b. A second place in the term at the answer: refused with the invitation's
 *     sentence, writing nothing, unless an admin made the offer as one.
 *  3. Put back: an admin and a lead, once, emailing once, the seat and the
 *     register untouched; everybody else Not found; a facilitator's standing
 *     refused; twice told it is done; the list; the Facilitators view; the
 *     list drawn and pressed: a put back's sentence stays above it when the
 *     row goes, for either fate of the email, the last row too.
 *  4. The account's deletion clears who ended a standing.
 *  5. One writer of a place given by hand; each client component keyed.
 *  6. A combined form: nothing of this.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { createElement as h } from "react";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, ROUND, AGI, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, applySeed, q, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { walkSource } from "./lib/functionScan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Tue 26 Jan 2027, 10am in London. */
const NOW = new Date("2027-01-26T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";
const SITE = process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__coFacilitatorOffer", [
  ["firebase-admin/firestore", FIRESTORE],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__coFacilitatorOfferHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  [
    "@/lib/courses/finishing/record",
    "export function liveGroupsOf(runId, groups) { return groups.filter((group) => !group.archived && group.runId === runId); }\n" +
      "export async function finishedForMember() { return false; }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const R = {
  decide: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "[uid]", "decide"),
  again: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "[uid]", "resend"),
  test: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "test"),
  answer: await formRoute("intakes", "[intakeId]", "facilitate", "answer"),
  putBack: await formRoute("programmes", "[programmeId]", "facilitators", "co-facilitators", "[uid]", "put-back"),
  facilitators: await courseRoute("runs", "[runId]", "facilitators"),
};
const C = await loadTs(join("lib", "courses", "facilitating", "coFacilitatorWords.ts"));
const D = await loadTs(join("lib", "courses", "facilitating", "decideWords.ts"));
const I = await loadTs(join("lib", "courses", "facilitating", "invitationWords.ts"));
const readLib = await loadTs(join("lib", "courses", "facilitating", "applicationRead.ts"));
const applyPage = await loadTs(join("lib", "courses", "facilitating", "applyPage.ts"));
const putBackLib = await loadTs(join("lib", "courses", "facilitating", "coFacilitatorPutBack.ts"));
const testLib = await loadTs(join("lib", "applications", "intakes", "decide", "facilitatorDecisionTest.ts"));
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const decideModel = await loadTs(join("lib", "applications", "intakes", "decide", "model.ts"));
const replyRules = await loadTs(join("lib", "applications", "intakes", "apply", "replyRules.ts"));
const placesLib = await loadTs(join("lib", "applications", "intakes", "decide", "places.ts"));
const adminFirstWords = await loadTs(join("lib", "applications", "intakes", "decide", "adminFirstWords.ts"));

/**
 * THE CO-FACILITATORS LIST, drawn and pressed with no browser (React's hooks drawn by `tests/lib/handRenderer.mjs`):
 * its requests go to the real put-back route in this world, and a refresh hands it the rows the server reads again,
 * as the page would.
 */
const HAND = "__coFacilitatorsHand";
const browser = { router: null, setRows: null };
globalThis.__coFacilitatorsBrowser = browser;
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const SHEETS = new Set();
for (const file of walkSource(join(ROOT, "src"))) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/navigation", "export function useRouter() { return globalThis.__coFacilitatorsBrowser.router; }"],
    ["next/link", "export default function Link() { return null; }"],
    ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const { default: CoFacilitatorsList } = await hand.loadTs(join("features", "applications", "groups", "facilitators", "CoFacilitators.tsx"));
const { default: DecidePanel } = await hand.loadTs(join("features", "applications", "facilitate", "FacilitatorDecidePanel.tsx"));

/** The Facilitators view as far as the list: the rows the server last read, handed to the one list, keyed as the page keys it. */
function ListPage({ rows: start, tested }) {
  const [rows, setRows] = globalThis[HAND].useState(start);
  browser.setRows = setRows;
  return h(CoFacilitatorsList, { key: `${TERM}/${INTAKE}`, termId: TERM, intakeId: INTAKE, rows, tested, closed: null });
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

for (const [uid, name] of [
  ["rowan", "Rowan Pike"],
  ["sefa", "Sefa Lind"],
  ["juno", "Juno Hart"],
]) {
  CAST[uid] = session(uid, "member", false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");

const SPRING = RUN.agiSpring;
const COURSE = "AGI Strategy Fellowship";
const GROUP = "agi-spring-2027-tuesday__grp00091";
const P = { roundId: TERM, programmeId: INTAKE };
const COMBINED = { roundId: ROUND, programmeId: AGI };
const facPath = (uid) => `courseFacilitating/${SPRING}__facapply__${uid}`;
const standingPath = (uid) => `courseFacilitating/${SPRING}__standing__${uid}`;
const placePath = (uid, intakeId = INTAKE) => `intakeApplications/${TERM}__${intakeId}__${uid}`;
const rowPath = (uid) => `courseApplications/${SPRING}__${uid}`;
const seatPath = (uid) => `courseEnrolments/${SPRING}__${uid}`;
const read = (path) => world.db.read(path);
const QUESTIONS = [q("why", "What would you bring to a group?", { type: "long", minWords: null, maxWords: null })];
/** A day to answer by, after today: a day of this suite's own. */
const ANSWER_BY = "2027-03-24";
const ANSWER_BY_DAY = "Wed 24 Mar";
const PAGE = `${SITE}/applications/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE)}/facilitate`;

function sentApplication(uid, over = {}) {
  const sentAt = new Date(NOW.getTime() - 60 * 60 * 1000);
  return {
    kind: "application",
    runId: SPRING,
    termId: TERM,
    intakeId: INTAKE,
    uid,
    startedAt: new Date(sentAt.getTime() - 60 * 60 * 1000),
    answers: { why: `Answer from ${uid}.` },
    questions: QUESTIONS,
    sentAt,
    decision: null,
    byUid: "",
    decidedAt: null,
    toldAt: null,
    message: "",
    ...over,
  };
}

/** A place on the intake given by hand before now. */
const handPlace = (uid) => ({
  termId: TERM,
  intakeId: INTAKE,
  courseId: null,
  uid,
  email: `${uid}@example.com`,
  displayName: CAST[uid]?.displayName ?? uid,
  via: "hand",
  stage: "started",
  answers: {},
  sharedSnapshot: null,
  sentAt: null,
  afterDeadline: false,
  addedByUid: "tess",
  result: { outcome: "accept", sentAt: new Date("2027-01-20T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
  reply: null,
});

const fingerprintTest = (kind) => ({ byUid: "tess", at: new Date("2027-01-20T10:00:00Z"), wording: testLib.facilitatorDecisionFingerprint(kind), to: "me" });

function seed({ places = 3, tested = ["co-facilitator", "put-back"] } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15", places } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  for (const uid of ["rowan", "sefa", "juno", "nadia"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of ["rowan", "sefa", "juno"]) base[facPath(uid)] = sentApplication(uid);
  const settings = base[settingsPath(INTAKE)];
  base[settingsPath(INTAKE)] = {
    ...settings,
    emailTests: { ...(settings.emailTests ?? {}), ...Object.fromEntries(tested.map((kind) => [testLib.DECISION_TEST_KIND[kind], fingerprintTest(kind)])) },
  };
  return base;
}

function fresh(options) {
  globalThis.__coFacilitatorOfferHits?.clear();
  reset(seed(options));
  world.mail.length = 0;
  world.mailFate = null;
  mock.timers.setTime(NOW.getTime());
}

const offer = (who, uid, body = {}, options = {}) =>
  call(who, R.decide.POST, { ...(options.params ?? P), uid }, { body: { decision: "co-facilitator", answerBy: ANSWER_BY, ...body }, viewAs: options.viewAs });
const answer = (who, value, options = {}) =>
  call(who, R.answer.POST, options.params ?? { roundId: TERM, intakeId: INTAKE }, { body: { answer: value }, viewAs: options.viewAs });
const putBack = (who, uid, note = "", options = {}) => call(who, R.putBack.POST, { ...(options.params ?? P), uid }, { body: { note }, viewAs: options.viewAs });

async function emailText(sent) {
  const html = await render(sent.react);
  return html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#820[23];|[\u200b-\u200f]/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
}

const OUTSIDERS = [
  ["lloyd", "a reviewer of the intake"],
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "a facilitator of a group of another run"],
  ["nobody", "a member on nothing"],
];

/** A Deprioritise flag on the person's record, as an admin sets one: the one kind that asks for an admin first. */
const flagPath = (uid) => `memberConductFlags/${uid}`;
const FLAGGED_AT = new Date("2026-12-04T15:20:00Z");
const deprioritised = (uid) => ({
  uid,
  entries: [{
    id: "coflag0001", kind: "deprioritise", about: { kind: "other", label: "A note of the suite's own" }, reason: "Words of the suite's own.",
    setByUid: "adminq", setByName: "Orla Vance", setAt: FLAGGED_AT, reasonByUid: "adminq", reasonByName: "Orla Vance", reasonAt: FLAGGED_AT,
    changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: "2099-05-11",
  }],
  updatedAt: FLAGGED_AT,
});
const showings = () => world.db.paths().filter((path) => path.startsWith("recordOpenings/")).map(read).filter((row) => row.kind === "conduct-flag-marker");
const allButOpenings = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, read(path)]));

/** Offered by Tess, answered by the person: the usual way to a co-facilitator. */
async function offeredAndAnswered(uid, value = "yes") {
  assert.equal((await offer("tess", uid)).status, 200);
  const res = await answer(uid, value);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  world.mail.length = 0;
}

// ---------------------------------------------------------------------------
// 1. The offer
// ---------------------------------------------------------------------------

describe("1. the third outcome: an offer to co-facilitate", () => {
  test("an admin and the intake's lead offer it; a reviewer and everybody else are Not found; a view-as session and a signed-out caller are refused", async () => {
    fresh();
    const before = everything();
    for (const [who, what] of OUTSIDERS) assert.equal((await offer(who, "rowan")).status, 404, what);
    assert.equal((await offer(null, "rowan")).status, 401);
    assert.equal((await offer("tess", "rowan", {}, { viewAs: true })).status, 403);
    assert.equal((await offer("zach", "rowan", {}, { params: COMBINED })).status, 404, "a combined form");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    assert.equal((await offer("zach", "sefa")).status, 200, "an admin");
    assert.equal((await offer("tess", "rowan")).status, 200, "the intake's lead");
  });

  test("its email is tested first, and it needs a day to answer by, tomorrow or later", async () => {
    fresh({ tested: [] });
    const before = everything();
    const untested = await offer("tess", "rowan");
    assert.deepEqual([untested.status, untested.body.error], [409, D.testFirstOf("co-facilitator")]);
    fresh();
    for (const answerBy of [undefined, "", "2027-01-26", "2027-02-30", "tomorrow"]) {
      const res = await offer("tess", "rowan", { answerBy });
      assert.deepEqual([res.status, res.body.error], [400, C.CHOOSE_ANSWER_BY], String(answerBy));
    }
    assert.equal(JSON.stringify(read(facPath("rowan"))), JSON.stringify(seed()[facPath("rowan")]), "nothing written");
    assert.ok(before);
  });

  test("writes the decision, its day and no answer; no place and no standing; one email in the owner's words with two buttons to their own page", async () => {
    fresh();
    const page = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "rowan");
    assert.deepEqual(page.view.offer, { tested: true, refusal: null, line: "Rowan takes 1 of the 3 places left on the course." });
    const res = await offer("tess", "rowan", { note: "not kept for an offer" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.decision, res.body.emailed, res.body.said], ["co-facilitator", true, "Offered Rowan co-facilitator and emailed them."]);
    const record = read(facPath("rowan"));
    assert.deepEqual(
      [record.decision, record.byUid, record.decidedAt?.getTime(), record.message, record.answerBy, record.answer, record.answeredAt],
      ["co-facilitator", "tess", NOW.getTime(), "", ANSWER_BY, null, null],
    );
    assert.ok(record.toldAt instanceof Date);
    assert.equal(read(standingPath("rowan")), undefined, "no standing at the offer");
    assert.equal(read(placePath("rowan")), undefined, "no place at the offer");
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.subject, sent.kind, sent.actorUid], ["rowan@example.com", `An offer for ${COURSE}`, "course-facilitator-application-co-facilitator", "tess"]);
    const text = await emailText(sent);
    assert.ok(
      text.includes(
        `Hi Rowan, thank you for applying to facilitate. We'd like to offer you something a little different: to co-facilitate. You'd take part in a group like everybody else, with the same sessions, work and certificate, and you'd also see the facilitators' plan for each week and help an experienced facilitator run the session. If you'd rather simply take part, you can choose that and you'll have an ordinary place. Please answer by ${ANSWER_BY_DAY}.`,
      ),
      text,
    );
    const html = await render(sent.react);
    assert.ok(text.includes("Yes, I'll co-facilitate") && text.includes("I'd rather take part as a participant"));
    assert.equal(html.split(`href="${PAGE}"`).length - 1, 2, "both buttons open their own page");
    const after = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "rowan");
    assert.equal(after.view.decided, "Decided: Co-facilitator, offered by Tess Okoro, Tue 26 Jan.");
    assert.equal(after.view.answered, null);
    assert.equal((await readLib.readFacilitatorApplicationForStaff(world.db, CAST.lloyd, TERM, INTAKE, "rowan")).view.decided, after.view.decided, "a reviewer reads the decision");
  });

  test("the panel's Co-facilitator card says, inside the card, its two lines and that it is an offer: three paragraphs", async () => {
    browser.router = { refresh() {} };
    try {
      const page = makeHandRenderer(HAND);
      const tested = { yes: true, no: true, "co-facilitator": true };
      await page.mount(h(DecidePanel, { termId: TERM, intakeId: INTAKE, uid: "rowan", first: "Rowan", tested, closed: null, offer: { refusal: null, line: null } }));
      const cardOf = (value) => {
        const walk = (nodes) => {
          for (const node of nodes) {
            if (typeof node === "string") continue;
            if (node.type === "label" && node.children.some((child) => typeof child !== "string" && child.type === "input" && child.props.value === value)) return node;
            const found = walk(node.children);
            if (found) return found;
          }
          return null;
        };
        return walk(page.elements().filter((el) => el.type === "fieldset"));
      };
      const partsOf = (label) => {
        const out = [];
        const walk = (nodes) => nodes.forEach((node) => (typeof node === "string" ? null : node.props.className === "notePart" ? out.push(node.children.join("")) : walk(node.children)));
        walk([label]);
        return out;
      };
      assert.deepEqual(partsOf(cardOf("co-facilitator")), [...C.coFacilitatorCard("Rowan")]);
      assert.deepEqual(partsOf(cardOf("co-facilitator")).at(-1), "This is an offer. Rowan answers yes, or chooses to take part as a regular participant.");
      // Chosen: the offer's sentence is the card's, said once, and the day to answer by is asked.
      cardOf("co-facilitator").children.find((child) => child.type === "input").props.onChange();
      await page.settle();
      assert.equal(page.text().split(C.isAnOffer("Rowan")).length - 1, 1);
      assert.ok(page.text().includes(C.ANSWER_BY));
    } finally {
      browser.router = null;
    }
  });

  test("for an account with no name the card's sentence starts with This person, while the buttons say this person", async () => {
    fresh();
    const account = read("users/juno");
    world.db.seed("users/juno", { ...account, displayName: "", profile: { ...account.profile, preferredName: "" } });
    const { view } = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "juno");
    assert.equal(view.first, D.THIS_PERSON, "the page hands the panel the name as it sits inside a sentence");
    browser.router = { refresh() {} };
    try {
      const page = makeHandRenderer(HAND);
      const tested = { yes: true, no: true, "co-facilitator": true };
      await page.mount(h(DecidePanel, { termId: TERM, intakeId: INTAKE, uid: "juno", first: view.first, tested, closed: null, offer: view.offer }));
      const text = page.text();
      assert.ok(text.includes("This is an offer. This person answers yes, or chooses to take part as a regular participant."), text);
      assert.ok(!text.includes("This is an offer. this person"), "never a sentence started in lower case");
      const find = (nodes, match) => {
        for (const node of nodes) {
          if (typeof node === "string") continue;
          if (match(node)) return node;
          const found = find(node.children, match);
          if (found) return found;
        }
        return null;
      };
      find(page.elements(), (node) => node.type === "input" && node.props.value === "co-facilitator").props.onChange();
      await page.settle();
      assert.ok(page.text().includes(C.offerCoFacilitator(D.THIS_PERSON)), "inside a sentence it stays this person");
    } finally {
      browser.router = null;
    }
  });

  test("somebody who holds a place already is offered it, with the line that says so; each other record refuses in its sentence, writing nothing", async () => {
    fresh();
    world.db.seed(placePath("rowan"), handPlace("rowan"));
    assert.equal((await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "rowan")).view.offer.line, "Rowan already holds a place on the course.");
    assert.equal((await offer("tess", "rowan")).status, 200);
    const cases = [
      ["an application not sent", { ...handPlace("sefa"), via: "form", addedByUid: null, result: null, stage: "draft" }, C.decideTheirCourseFirst("Sefa")],
      ["an offer of a place not answered", { ...handPlace("sefa"), via: "form", addedByUid: null, stage: "sent", wasSent: true, sentAt: new Date("2027-01-10T10:00:00Z") }, C.offerWaiting("Sefa")],
      ["a place given back", { ...handPlace("sefa"), reply: { answer: "cannot", at: new Date("2027-01-21T10:00:00Z"), reason: "" } }, C.placeEnded("Sefa")],
    ];
    for (const [what, raw, words] of cases) {
      fresh();
      world.db.seed(placePath("sefa"), raw);
      const page = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "sefa");
      assert.equal(page.view.offer.refusal, words, `${what}: the panel says so`);
      const before = everything();
      const res = await offer("tess", "sefa");
      assert.deepEqual([res.status, res.body.error], [409, words], what);
      assert.equal(everything(), before, what);
      assert.equal(world.mail.length, 0, what);
    }
  });

  test("past the places set, the house's question, nothing written; with the yes it goes; never a refusal", async () => {
    fresh({ places: 1 });
    world.db.seed(placePath("juno"), handPlace("juno"));
    const before = everything();
    const asked = await offer("tess", "rowan");
    assert.equal(asked.status, 409);
    assert.equal(asked.body.question, decideModel.overPlacesQuestion({ offers: 2, places: 1 }));
    assert.equal(asked.body.question, "That’s 2 offers for 1 place. Send anyway?");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    const yes = await offer("tess", "rowan", { anyway: true });
    assert.equal(yes.status, 200);
    assert.equal(world.mail.length, 1);
  });

  test("an open offer holds a place: with one left and one offer out, the next panel draws no place left and its press is asked", async () => {
    fresh({ places: 1 });
    const lineFor = async (uid) => (await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, uid)).view.offer.line;
    assert.equal(await lineFor("rowan"), "Rowan takes the 1 place left on the course.");
    assert.equal((await offer("tess", "rowan")).status, 200, "the first offer takes the last place");
    assert.equal(await lineFor("sefa"), null, "no place left: no line says one is taken");
    world.mail.length = 0;
    const before = everything();
    const asked = await offer("tess", "sefa");
    assert.deepEqual([asked.status, asked.body.question], [409, "That’s 2 offers for 1 place. Send anyway?"]);
    assert.equal(everything(), before, "asked, nothing written");
    assert.equal(world.mail.length, 0);
    const yes = await offer("tess", "sefa", { anyway: true });
    assert.equal(yes.status, 200, "capacity warns and never blocks");
    // A course's own count of its places is as it was: an offer to co-facilitate holds none there.
    assert.equal((await placesLib.readIntakePlaces(world.db, TERM, INTAKE)).held, 0);
  });

  test("an offer once answered or put back stops counting: its place is counted once, as a place held", async () => {
    fresh({ places: 2 });
    const lineFor = async (uid) => (await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, uid)).view.offer.line;
    assert.equal((await offer("tess", "rowan")).status, 200);
    assert.equal(await lineFor("juno"), "Juno takes the 1 place left on the course.", "the open offer holds one");
    assert.equal((await answer("rowan", "yes")).status, 200);
    assert.equal(await lineFor("juno"), "Juno takes the 1 place left on the course.", "answered: the place it gave, not the offer");
    assert.equal((await putBack("tess", "rowan")).status, 200);
    assert.equal(await lineFor("juno"), "Juno takes the 1 place left on the course.", "put back: the place stays, nothing more");
    // An offer to somebody who holds a place already holds none beyond it.
    world.db.seed(placePath("sefa"), handPlace("sefa"));
    assert.equal((await offer("tess", "sefa")).status, 200);
    assert.equal(await lineFor("juno"), null, "Rowan's place and Sefa's: none left");
    assert.equal((await placesLib.readIntakePlaces(world.db, TERM, INTAKE)).held, 2);
  });

  test("somebody an admin has marked, with no place: the lead's offer is refused last with the marker's words, the showing recorded, nothing else written, nobody emailed", async () => {
    fresh();
    world.db.seed(flagPath("rowan"), deprioritised("rowan"));
    const before = allButOpenings();
    const refused = await offer("tess", "rowan");
    assert.equal(refused.status, 403, JSON.stringify(refused.body));
    assert.ok(refused.body.marker.admins.length > 0, "the admins are named");
    assert.deepEqual(refused.body, { error: adminFirstWords.adminFirstRefusal(refused.body.marker.admins), marker: { admins: refused.body.marker.admins } });
    assert.equal(allButOpenings(), before, "nothing written but the showing");
    assert.equal(world.mail.length, 0);
    assert.deepEqual(showings().map((row) => [row.actorUid, row.subjectUids, row.where]), [["tess", ["rowan"], "refused"]]);
  });

  test("the marker is asked only of a press that would make the offer: an admin is never asked, nor an offer to somebody who holds a place, nor one answered with the places question", async () => {
    fresh();
    world.db.seed(flagPath("rowan"), deprioritised("rowan"));
    const admin = await offer("zach", "rowan");
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.equal(read(facPath("rowan")).decision, "co-facilitator");
    fresh();
    world.db.seed(flagPath("sefa"), deprioritised("sefa"));
    world.db.seed(placePath("sefa"), handPlace("sefa"));
    assert.equal((await offer("tess", "sefa")).status, 200, "a place held: no place to give, so not asked");
    fresh({ places: 1 });
    world.db.seed(flagPath("rowan"), deprioritised("rowan"));
    world.db.seed(placePath("juno"), handPlace("juno"));
    const asked = await offer("tess", "rowan");
    assert.deepEqual([asked.status, asked.body.question], [409, "That’s 2 offers for 1 place. Send anyway?"], "the question first, as for anybody");
    assert.deepEqual(showings(), [], "nothing shown to anybody until a press would make the offer");
  });

  test("a reviewer never reaches the marker, and nothing a reviewer or the lead is sent before a press differs by it", async () => {
    const asEach = async () => {
      const out = {};
      for (const who of ["lloyd", "tess"]) out[who] = await readLib.readFacilitatorApplicationForStaff(world.db, CAST[who], TERM, INTAKE, "rowan");
      out.reviewerPress = await offer("lloyd", "rowan");
      return JSON.stringify(out);
    };
    fresh();
    const plain = await asEach();
    fresh();
    world.db.seed(flagPath("rowan"), deprioritised("rowan"));
    const marked = await asEach();
    assert.equal(marked, plain, "the page as the reviewer and the lead read it, and the reviewer's press, are the same");
    assert.equal(JSON.parse(marked).reviewerPress.status, 404);
    assert.deepEqual(showings(), []);
    assert.equal(world.mail.length, 0);
  });

  test("a second place in the term is an admin's to offer: a lead is refused, an admin is not", async () => {
    fresh();
    world.db.seed(placePath("rowan", INTAKE_TWO), { ...handPlace("rowan"), intakeId: INTAKE_TWO });
    const before = everything();
    const lead = await offer("tess", "rowan");
    assert.deepEqual([lead.status, lead.body.error], [403, C.SECOND_PLACE_OFFER]);
    assert.equal(everything(), before);
    assert.equal((await offer("zach", "rowan")).status, 200);
  });

  test("Send the email again sends the offer with its day; once answered there is nothing to send again", async () => {
    fresh();
    world.mailFate = "held";
    assert.equal((await offer("tess", "rowan")).status, 200);
    world.mailFate = null;
    world.mail.length = 0;
    const again = await call("tess", R.again.POST, { ...P, uid: "rowan" }, {});
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.ok((await emailText(world.mail.at(-1))).includes(`Please answer by ${ANSWER_BY_DAY}.`));

    // Its email never went, and then they answered: nothing is asked of them any more, so nothing is sent again.
    fresh();
    world.mailFate = () => "held";
    assert.equal((await offer("tess", "rowan")).status, 200);
    world.mailFate = null;
    assert.equal(read(facPath("rowan")).toldAt, null, "the offer's email did not go");
    assert.equal((await answer("rowan", "participant")).status, 200);
    const staff = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "rowan");
    assert.equal(staff.view.email, null, "no line about the offer's email, and no press to send it again");
    world.mail.length = 0;
    const before = everything();
    const answered = await call("tess", R.again.POST, { ...P, uid: "rowan" }, {});
    assert.deepEqual([answered.status, answered.body.error], [409, decideModel.NOTHING_TO_SEND_AGAIN]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0, "nobody emailed");
  });
});

// ---------------------------------------------------------------------------
// 2. The answer
// ---------------------------------------------------------------------------

describe("2. the person's own answer", () => {
  test("their page shows the offer with its two buttons, and once answered what they chose", async () => {
    fresh();
    assert.equal((await offer("tess", "rowan")).status, 200);
    const open = await applyPage.loadFacilitatePage(world.db, CAST.rowan, TERM, INTAKE, new Date());
    assert.equal(open.state, "sent");
    assert.deepEqual(open.offer, { state: "open", title: `An offer for ${COURSE}`, paragraphs: C.offerMiddle(ANSWER_BY_DAY) });
    assert.equal((await answer("rowan", "yes")).status, 200);
    const answered = await applyPage.loadFacilitatePage(world.db, CAST.rowan, TERM, INTAKE, new Date());
    assert.deepEqual(answered.offer, { state: "answered", title: `An offer for ${COURSE}`, line: C.ANSWER_LINE.yes(COURSE) });
    assert.equal((await applyPage.loadFacilitatePage(world.db, CAST.sefa, TERM, INTAKE, new Date())).offer, null, "no offer on another's page");
  });

  test("yes with no place: a place written as a place given by hand, the standing, the answer, one email", async () => {
    fresh();
    assert.equal((await offer("tess", "rowan")).status, 200);
    world.mail.length = 0;
    const res = await answer("rowan", "yes");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.answer, res.body.said], ["yes", C.ANSWER_LINE.yes(COURSE)]);
    const record = read(facPath("rowan"));
    assert.deepEqual([record.answer, record.answeredAt?.getTime()], ["yes", NOW.getTime()]);
    const place = read(placePath("rowan"));
    assert.deepEqual(
      [place.via, place.addedByUid, place.result.outcome, place.result.sentAt?.getTime(), place.reply, place.sentAt, place.email],
      ["hand", "tess", "accept", NOW.getTime(), null, null, "rowan@example.com"],
    );
    assert.equal(read(rowPath("rowan")).status, "accepted", "their row on the run, as a hand-over writes it");
    const standing = read(standingPath("rowan"));
    assert.deepEqual([standing.kind, standing.role, standing.how, standing.byUid, standing.endedAt], ["standing", "co-facilitator", "application", "tess", null]);
    assert.equal(read(seatPath("rowan")), undefined, "no seat and no group");
    assert.deepEqual(world.mail.map((each) => [each.to, each.subject, each.kind, each.actorUid]), [["rowan@example.com", `You’re co-facilitating ${COURSE}`, "course-co-facilitator-answer", "rowan"]]);
    const text = await emailText(world.mail[0]);
    assert.ok(text.includes(`Hi Rowan, You're co-facilitating ${COURSE}. We'll tell you your group and who you're paired with once groups are set.`), text);
    const staff = await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, "rowan");
    assert.equal(staff.view.answered, "Said yes, Tue 26 Jan");
    assert.equal((await readLib.readFacilitatorApplicationForStaff(world.db, CAST.lloyd, TERM, INTAKE, "rowan")).view.answered, null, "a reviewer is not told who co-facilitates");
  });

  test("yes holding a place: the standing alone; participant with no place: the place alone; participant holding a place: the answer alone", async () => {
    fresh();
    world.db.seed(placePath("rowan"), handPlace("rowan"));
    assert.equal((await offer("tess", "rowan")).status, 200);
    const placeBefore = JSON.stringify(read(placePath("rowan")));
    assert.equal((await answer("rowan", "yes")).status, 200);
    assert.equal(JSON.stringify(read(placePath("rowan"))), placeBefore, "their place untouched");
    assert.equal(read(standingPath("rowan")).role, "co-facilitator");

    fresh();
    assert.equal((await offer("tess", "sefa")).status, 200);
    world.mail.length = 0;
    assert.equal((await answer("sefa", "participant")).status, 200);
    assert.equal(read(placePath("sefa")).via, "hand");
    assert.equal(read(standingPath("sefa")), undefined, "no standing for a participant");
    assert.deepEqual(world.mail.map((each) => each.subject), [`Your place on ${COURSE}`]);
    assert.ok((await emailText(world.mail[0])).includes(C.ANSWER_LINE.participant(COURSE)));
    assert.equal((await readLib.readFacilitatorApplicationForStaff(world.db, CAST.zach, TERM, INTAKE, "sefa")).view.answered, "Chose to take part as a participant, Tue 26 Jan");

    fresh();
    world.db.seed(placePath("juno"), handPlace("juno"));
    assert.equal((await offer("tess", "juno")).status, 200);
    const held = JSON.stringify(read(placePath("juno")));
    assert.equal((await answer("juno", "participant")).status, 200);
    assert.equal(JSON.stringify(read(placePath("juno"))), held, "their place untouched");
    assert.deepEqual([read(standingPath("juno")), read(rowPath("juno")), read(facPath("juno")).answer], [undefined, undefined, "participant"], "the answer alone");
  });

  test("a second answer is told it is answered; somebody with no offer, a bad body, a view-as session and a combined form are refused; after the day is taken", async () => {
    fresh();
    assert.equal((await offer("tess", "rowan")).status, 200);
    mock.timers.setTime(new Date("2027-03-26T13:47:00Z").getTime());
    assert.equal((await answer("rowan", "participant")).status, 200, "after the day: nothing lapses");
    const before = everything();
    const second = await answer("rowan", "yes");
    assert.deepEqual([second.status, second.body.error], [409, C.ANSWERED_ALREADY]);
    const none = await answer("sefa", "yes");
    assert.deepEqual([none.status, none.body.error], [404, C.NO_OFFER], "an application not offered");
    assert.deepEqual([(await answer("nobody", "yes")).status, (await answer("nobody", "yes")).body.error], [404, C.NO_OFFER], "somebody with no application");
    assert.equal((await answer("rowan", "maybe")).status, 400);
    // A view-as session: refused first by the applicant lane's gate, before the session or the body.
    const route = codeOf("src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/answer/route.ts");
    assert.ok(route.indexOf("await requireIntakeApplicant()") >= 0 && route.indexOf("await requireIntakeApplicant()") < route.indexOf("readJsonBody("), "view-as first");
    assert.equal((await answer(null, "yes")).status, 401);
    assert.equal((await answer("rowan", "yes", { params: { roundId: ROUND, intakeId: AGI } })).status, 404, "a combined form");
    assert.equal(everything(), before);
  });

  test("what they held changed since the offer: refused in the person's sentence, nothing written", async () => {
    fresh();
    assert.equal((await offer("tess", "rowan")).status, 200);
    world.db.seed(placePath("rowan"), { ...handPlace("rowan"), via: "form", addedByUid: null, result: null, stage: "draft" });
    const before = everything();
    const res = await answer("rowan", "yes");
    assert.deepEqual([res.status, res.body.error], [409, C.PLACE_CHANGED]);
    assert.equal(everything(), before);
    // Their page draws the offer with no buttons, and the sentence a press of either would be told.
    const page = await applyPage.loadFacilitatePage(world.db, CAST.rowan, TERM, INTAKE, new Date());
    assert.deepEqual(page.offer, { state: "closed", title: `An offer for ${COURSE}`, line: C.PLACE_CHANGED });
    // A place that ended after the offer: the same.
    fresh();
    assert.equal((await offer("tess", "sefa")).status, 200);
    world.db.seed(placePath("sefa"), { ...handPlace("sefa"), reply: { answer: "cannot", at: new Date(NOW.getTime() - 20 * 60 * 1000), reason: "" } });
    assert.deepEqual((await applyPage.loadFacilitatePage(world.db, CAST.sefa, TERM, INTAKE, new Date())).offer.state, "closed");
    assert.equal((await answer("sefa", "participant")).body.error, C.PLACE_CHANGED);
  });

  test("a place the hand-over cannot give, on a course still running, is told to try again, never that the course has closed", async () => {
    fresh();
    assert.equal((await offer("tess", "rowan")).status, 200);
    // A row of theirs on the run that is not a place, from another door: the hand-over refuses it.
    world.db.seed(rowPath("rowan"), { runId: SPRING, uid: "rowan", status: "rejected" });
    world.mail.length = 0;
    const before = everything();
    const res = await answer("rowan", "yes");
    assert.deepEqual([res.status, res.body.error], [409, C.COULD_NOT_ANSWER]);
    assert.notEqual(res.body.error, I.CLOSED);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

describe("2b. an answer never gives a second place in the term that no admin gave", () => {
  const otherCourse = () => read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO].name;
  const placeElsewhere = (uid) => world.db.seed(placePath(uid, INTAKE_TWO), { ...handPlace(uid), intakeId: INTAKE_TWO });

  for (const [maker, what] of [
    ["tess", "made by the intake's lead"],
    ["zach", "made by an admin while they held nothing"],
  ]) {
    test(`an offer ${what}, then a place on another course of the term, then their answer: refused in the invitation's sentence, nothing written, nobody emailed`, async () => {
      for (const value of ["yes", "participant"]) {
        fresh();
        assert.equal((await offer(maker, "rowan")).status, 200);
        assert.equal(read(facPath("rowan")).offeredAsSecondPlace, false, "made while they held nothing");
        placeElsewhere("rowan");
        world.mail.length = 0;
        const before = everything();
        const res = await answer("rowan", value);
        assert.deepEqual([res.status, res.body.error], [409, replyRules.alreadyHoldsAPlace(otherCourse())], value);
        assert.ok(res.body.error.includes(otherCourse()), "names the other course");
        assert.equal(everything(), before, `${value}: the whole of what was written is nothing`);
        assert.equal(world.mail.length, 0, `${value}: nobody emailed`);
      }
    });
  }

  test("an admin's offer made beside a place already held: the answer writes the second place with the admin's account, as before", async () => {
    fresh();
    placeElsewhere("rowan");
    assert.equal((await offer("zach", "rowan")).status, 200);
    assert.equal(read(facPath("rowan")).offeredAsSecondPlace, true);
    world.mail.length = 0;
    const res = await answer("rowan", "yes");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const place = read(placePath("rowan"));
    assert.deepEqual([place.via, place.addedByUid, place.secondPlaceByUid], ["hand", "zach", "zach"]);
    assert.equal(read(standingPath("rowan")).role, "co-facilitator");
    assert.deepEqual(world.mail.map((each) => each.kind), ["course-co-facilitator-answer"]);
  });

  test("no place elsewhere: the answer gives the place as before, marked as no second place", async () => {
    for (const maker of ["tess", "zach"]) {
      fresh();
      assert.equal((await offer(maker, "rowan")).status, 200);
      assert.equal((await answer("rowan", "participant")).status, 200, maker);
      const place = read(placePath("rowan"));
      assert.deepEqual([place.via, place.addedByUid, "secondPlaceByUid" in place], ["hand", maker, false], maker);
    }
  });

  test("an answer that writes no place is not asked: somebody holding a place on the intake says yes beside another course's place", async () => {
    fresh();
    world.db.seed(placePath("rowan"), handPlace("rowan"));
    assert.equal((await offer("tess", "rowan")).status, 200);
    placeElsewhere("rowan");
    assert.equal((await answer("rowan", "yes")).status, 200);
    assert.equal(read(standingPath("rowan")).role, "co-facilitator");
  });

  // An offer the answer can only refuse as a second place no admin gave is closed where it is read, never left open.
  const lineFor = async (uid) => (await readLib.readFacilitatorApplicationForStaff(world.db, CAST.tess, TERM, INTAKE, uid)).view.offer.line;
  const cardOf = async (uid) => (await applyPage.loadFacilitatePage(world.db, CAST[uid], TERM, INTAKE, new Date())).offer;

  for (const [maker, what] of [
    ["tess", "the intake's lead"],
    ["zach", "an admin while they held nothing"],
  ]) {
    test(`an offer made by ${what}, then a place on another course of the term: their card is closed in the sentence a press is told, and it holds no place`, async () => {
      fresh({ places: 2 });
      assert.equal((await offer(maker, "rowan")).status, 200);
      assert.equal(await lineFor("juno"), "Juno takes the 1 place left on the course.", "open, the offer holds a place");
      placeElsewhere("rowan");
      const words = replyRules.alreadyHoldsAPlace(otherCourse());
      const before = everything();
      assert.deepEqual(await cardOf("rowan"), { state: "closed", title: `An offer for ${COURSE}`, line: words }, "no buttons");
      assert.equal(await lineFor("juno"), "Juno takes 1 of the 2 places left on the course.", "the panel's line counts it no more");
      assert.equal(everything(), before, "reading writes nothing");
      const res = await answer("rowan", "yes");
      assert.deepEqual([res.status, res.body.error], [409, words], "the press is told the card's sentence");
    });
  }

  test("the decision's own count leaves it out too: with one place and that offer out, the next offer is made without the places question", async () => {
    fresh({ places: 1 });
    assert.equal((await offer("tess", "rowan")).status, 200);
    placeElsewhere("rowan");
    world.mail.length = 0;
    const res = await offer("tess", "sefa");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.question, undefined, "not asked: the offer that can only be refused holds no place");
    assert.equal(world.mail.length, 1);
  });

  test("an offer an answer can still take stays open and counted: an admin's made as a second place, and a course held alongside", async () => {
    fresh({ places: 1 });
    placeElsewhere("rowan");
    assert.equal((await offer("zach", "rowan")).status, 200);
    assert.equal(read(facPath("rowan")).offeredAsSecondPlace, true);
    assert.equal((await cardOf("rowan")).state, "open", "an admin's second place: open");
    assert.equal(await lineFor("sefa"), null, "and it holds the one place");
    fresh({ places: 1 });
    world.db.seed(settingsPath(INTAKE), { ...read(settingsPath(INTAKE)), heldAlongside: [INTAKE_TWO] });
    assert.equal((await offer("tess", "rowan")).status, 200);
    placeElsewhere("rowan");
    assert.equal((await cardOf("rowan")).state, "open", "held alongside: no second place, open");
    assert.equal(await lineFor("sefa"), null);
    const res = await answer("rowan", "participant");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal("secondPlaceByUid" in read(placePath("rowan")), false);
  });
});

// ---------------------------------------------------------------------------
// 3. Put back
// ---------------------------------------------------------------------------

describe("3. put back to a participant", () => {
  test("an admin and the intake's lead: the standing ends, one email always, the seat and the register untouched", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offeredAndAnswered("rowan");
      // A seat Publish has told about its group: the email names the group.
      world.db.seed(seatPath("rowan"), { runId: SPRING, uid: "rowan", role: "learner", status: "active", groupId: GROUP, allocatedEmailAt: new Date("2027-01-22T10:00:00Z"), toldGroupId: GROUP });
      world.db.seed(`courseGroups/${GROUP}`, { runId: SPRING, name: "Kestrel group", facilitatorUids: ["claudia"], memberCount: 1, archived: false });
      const seat = JSON.stringify(read(seatPath("rowan")));
      const group = JSON.stringify(read(`courseGroups/${GROUP}`));
      const res = await putBack(who, "rowan", "Thank you for your help so far.");
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual([res.body.emailed, res.body.said], [true, "Put Rowan back to a participant and emailed them."], who);
      const standing = read(standingPath("rowan"));
      assert.deepEqual([standing.role, standing.endedAt?.getTime(), standing.endedByUid], ["co-facilitator", NOW.getTime(), who]);
      assert.equal(JSON.stringify(read(seatPath("rowan"))), seat, "the seat untouched");
      assert.equal(JSON.stringify(read(`courseGroups/${GROUP}`)), group, "the group and its facilitators untouched");
      assert.equal(read(placePath("rowan")).via, "hand", "the place untouched");
      assert.deepEqual(world.mail.map((each) => [each.to, each.subject, each.kind, each.actorUid]), [["rowan@example.com", `Your part in ${COURSE}`, "course-co-facilitator-put-back", who]]);
      const text = await emailText(world.mail[0]);
      assert.ok(
        text.includes(
          "Hi Rowan, from now on you're taking part in Kestrel group as a participant and are no longer co-facilitating. Thank you for your help so far. Your place, your register and your work are unchanged.",
        ),
        text,
      );
    }
  });

  test("with no group yet, or a group Publish has not told them, the email names the course; the note is optional", async () => {
    const line = `Hi Rowan, from now on you're taking part in ${COURSE} as a participant and are no longer co-facilitating. Your place, your register and your work are unchanged.`;
    fresh();
    await offeredAndAnswered("rowan");
    assert.equal((await putBack("tess", "rowan")).status, 200);
    assert.ok((await emailText(world.mail[0])).includes(line), "no group yet");
    fresh();
    await offeredAndAnswered("rowan");
    world.db.seed(seatPath("rowan"), { runId: SPRING, uid: "rowan", role: "learner", status: "active", groupId: GROUP });
    world.db.seed(`courseGroups/${GROUP}`, { runId: SPRING, name: "Kestrel group", facilitatorUids: ["claudia"], memberCount: 1, archived: false });
    assert.equal((await putBack("tess", "rowan")).status, 200);
    const text = await emailText(world.mail[0]);
    assert.ok(text.includes(line) && !text.includes("Kestrel"), "a placement Publish has not told is never named");
  });

  test("a reviewer, a facilitator, a member and the other intake's lead are Not found; a facilitator's standing is refused; twice is told it is done; its test comes first", async () => {
    fresh();
    await offeredAndAnswered("rowan");
    const before = everything();
    for (const [who, what] of OUTSIDERS) assert.equal((await putBack(who, "rowan")).status, 404, what);
    assert.equal((await putBack(null, "rowan")).status, 401);
    assert.equal((await putBack("tess", "rowan", "", { viewAs: true })).status, 403);
    assert.equal((await putBack("zach", "rowan", "", { params: COMBINED })).status, 404, "a combined form");
    assert.equal(everything(), before);
    world.db.seed(standingPath("sefa"), { ...read(standingPath("rowan")), uid: "sefa", role: "facilitator", how: "by-hand" });
    assert.deepEqual([(await putBack("tess", "sefa")).status, (await putBack("tess", "sefa")).body.error], [409, C.notACoFacilitator("Sefa")]);
    assert.equal((await putBack("tess", "rowan")).status, 200);
    world.mail.length = 0;
    const twice = await putBack("tess", "rowan");
    assert.deepEqual([twice.status, twice.body.error], [409, C.putBackAlready("Rowan")]);
    assert.equal(world.mail.length, 0);
    fresh({ tested: ["co-facilitator"] });
    await offeredAndAnswered("rowan");
    const untested = await putBack("tess", "rowan");
    assert.deepEqual([untested.status, untested.body.error], [409, D.testFirstOf("put-back")]);
    assert.equal(read(standingPath("rowan")).endedAt, null);
  });

  test("the sentence a put back is answered stays above the list when its row goes, for either fate of the email, until the next press", async () => {
    fresh();
    await offeredAndAnswered("rowan");
    await offeredAndAnswered("sefa");
    const list = await putBackLib.listCoFacilitators(world.db, CAST.tess, TERM, INTAKE);
    assert.deepEqual(list.rows.map((row) => row.uid), ["rowan", "sefa"]);
    const refreshes = [];
    browser.router = {
      refresh() {
        // Drawn again from the server, as a refresh draws the page: the same list, its rows read afresh.
        refreshes.push(putBackLib.listCoFacilitators(world.db, CAST.tess, TERM, INTAKE).then((again) => browser.setRows(again.rows)));
      },
    };
    const fetched = mock.method(globalThis, "fetch", async (url, init) => {
      const match = /\/co-facilitators\/([^/]+)\/put-back$/.exec(String(url));
      assert.ok(match, `the list asked for ${url}`);
      const res = await putBack("tess", decodeURIComponent(match[1]), JSON.parse(init.body).note);
      return { ok: res.status < 400, status: res.status, json: async () => res.body };
    });
    try {
      const page = makeHandRenderer(HAND);
      await page.mount(h(ListPage, { rows: list.rows, tested: list.tested }));
      const pressFor = (first) => page.elements().find((el) => el.type === "button" && JSON.stringify(el.children).includes(C.putBackButton(first)));
      const saidOf = () => page.elements().filter((el) => el.type === "p" && (el.props.role === "status" || el.props.role === "alert"));

      // The email to Rowan does not go: put back all the same, and said so.
      world.mailFate = () => "held";
      pressFor("Rowan").props.onClick();
      await page.settle();
      await Promise.all(refreshes);
      await page.settle();
      assert.equal(read(standingPath("rowan")).endedByUid, "tess", "put back");
      assert.equal(refreshes.length, 1, "the list refreshes");
      assert.equal(pressFor("Rowan"), undefined, "Rowan's row has gone");
      assert.ok(pressFor("Sefa"), "Sefa's row is still there");
      assert.deepEqual(saidOf().map((el) => [el.props.role, el.children.join("")]), [["alert", C.putBackNotEmailed("Rowan")]]);
      const drawn = page.elements();
      assert.ok(drawn.indexOf(saidOf()[0]) < drawn.findIndex((el) => el.type === "ul"), "the sentence sits above the list");

      // The last row: the email goes; the list is empty and the sentence is still there, under the list's heading.
      world.mailFate = null;
      pressFor("Sefa").props.onClick();
      await page.settle();
      await Promise.all(refreshes);
      await page.settle();
      assert.equal(refreshes.length, 2);
      assert.equal(pressFor("Sefa"), undefined);
      assert.equal(page.elements().some((el) => el.type === "ul"), false, "no rows left");
      assert.deepEqual(saidOf().map((el) => [el.props.role, el.children.join("")]), [["status", C.putBackDone("Sefa")]], "the next press replaced the first's sentence");
      assert.ok(page.text().includes(C.CO_FACILITATORS));

      // Left and come back to: nothing to say, no co-facilitators, nothing drawn.
      const again = makeHandRenderer(HAND);
      await again.mount(h(ListPage, { rows: [], tested: true }));
      assert.equal(again.text(), "");
      assert.equal(fetched.mock.callCount(), 2);
    } finally {
      fetched.mock.restore();
      browser.router = null;
    }
  });

  test("the list names each co-facilitator for an admin and the lead, nobody else; the Facilitators view never lists one as waiting for a group", async () => {
    fresh();
    await offeredAndAnswered("rowan");
    for (const who of ["tess", "zach"]) {
      const list = await putBackLib.listCoFacilitators(world.db, CAST[who], TERM, INTAKE);
      assert.deepEqual(list, { rows: [{ uid: "rowan", name: "Rowan Pike", first: "Rowan" }], tested: true, closed: null }, who);
    }
    for (const [who] of OUTSIDERS) assert.equal(await putBackLib.listCoFacilitators(world.db, CAST[who], TERM, INTAKE), null, who);
    const view = await call("tess", R.facilitators.GET, { runId: SPRING }, { course: true });
    assert.equal(view.status, 200);
    assert.ok(!(view.body.waiting ?? []).some((each) => each.uid === "rowan"), "a co-facilitator waits for no group");
    assert.equal((await putBack("tess", "rowan")).status, 200);
    assert.deepEqual((await putBackLib.listCoFacilitators(world.db, CAST.tess, TERM, INTAKE)).rows, []);
  });
});

// ---------------------------------------------------------------------------
// 4. The account's deletion
// ---------------------------------------------------------------------------

describe("4. the account's deletion", () => {
  test("clears who ended a co-facilitator's standing, and who gave it, keeping the standing", async () => {
    fresh();
    await offeredAndAnswered("rowan");
    assert.equal((await putBack("tess", "rowan")).status, 200);
    await deletion.clearFacilitatorAsks(world.db, "tess");
    const standing = read(standingPath("rowan"));
    assert.deepEqual([standing.byUid, standing.endedByUid, standing.role, standing.endedAt?.getTime()], ["", "", "co-facilitator", NOW.getTime()]);
  });
});

// ---------------------------------------------------------------------------
// 5. Guards
// ---------------------------------------------------------------------------

const codeOf = (path) => stripSource(readFileSync(join(ROOT, path), "utf8"), { keepStrings: true });
const SRC = join(ROOT, "src");

describe("5. one writer of a place given by hand; each client component keyed", () => {
  /** Every file allowed to call the one writer of a place given by hand, with why. Checked both ways. */
  const HAND_PLACE_CALLERS = {
    "src/lib/applications/intakes/byHand/add.ts": "Add somebody on an intake's People tab: an admin or the intake's lead, after every refusal and warning of its own",
    "src/lib/courses/facilitating/coFacilitatorAnswer.ts": "the person's own answer to an offer to co-facilitate, when they held no place: the place the offer said they would take",
  };

  test("only place.ts writes a record marked as given by hand, and only the two callers call it", () => {
    const marking = [];
    const calling = [];
    for (const file of walkSource(SRC)) {
      const path = relative(ROOT, file).split("\\").join("/");
      const code = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
      // The record as it is written: marked as given by hand, then its stage (a reader's `{ via: "hand", … }` is not one).
      if (/\bvia:\s*"hand",\s*stage:/.test(code)) marking.push(path);
      if (/\bwriteHandPlaceIn\s*\(/.test(code) && path !== "src/lib/applications/intakes/byHand/place.ts") calling.push(path);
    }
    assert.deepEqual(marking, ["src/lib/applications/intakes/byHand/place.ts"]);
    assert.deepEqual(calling.sort(), Object.keys(HAND_PLACE_CALLERS).sort());
    for (const why of Object.values(HAND_PLACE_CALLERS)) assert.ok(why.length > 20);
  });

  test("each client component holding state about one record carries a key from the same values", () => {
    const page = codeOf("src/app/(public)/applications/[roundId]/[intakeId]/facilitate/page.tsx");
    assert.match(page, /<CoFacilitatorOffer key=\{`\$\{roundId\}\/\$\{intakeId\}`\} termId=\{roundId\} intakeId=\{intakeId\}/);
    const view = codeOf("src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/facilitators/page.tsx");
    assert.match(view, /<CoFacilitators key=\{`\$\{roundId\}\/\$\{programmeId\}`\} termId=\{roundId\} intakeId=\{programmeId\}/);
    const list = codeOf("src/features/applications/groups/facilitators/CoFacilitators.tsx");
    assert.match(list, /<PutBackRow key=\{row\.uid\}/);
    const screen = codeOf("src/features/applications/facilitate/FacilitatorApplicationScreen.tsx");
    assert.match(screen, /key=\{`\$\{view\.termId\}\/\$\{view\.intakeId\}\/\$\{view\.uid\}`\}\s+termId=\{view\.termId\}\s+intakeId=\{view\.intakeId\}\s+uid=\{view\.uid\}/);
  });

  test("the offer's words are the ones approved, word for word", () => {
    assert.equal(C.offerCoFacilitator("Rowan"), "Offer Rowan co-facilitator and email them");
    assert.equal(C.isAnOffer("Rowan"), "This is an offer. Rowan answers yes, or chooses to take part as a regular participant.");
    assert.equal(C.takesAPlace("Rowan", 13), "Rowan takes 1 of the 13 places left on the course.");
    assert.equal(C.takesAPlace("Rowan", 1), "Rowan takes the 1 place left on the course.");
    assert.equal(C.putBackButton("Rowan"), "Put Rowan back to a participant and email them");
    assert.equal(D.noteLabel("Rowan"), "Your note to Rowan (optional)");
    assert.equal(I.ANSWER_BY, C.ANSWER_BY);
  });
});

// ---------------------------------------------------------------------------
// 6. A combined form
// ---------------------------------------------------------------------------

describe("6. a combined form's programme takes nothing of this", () => {
  test("the offer, the answer and put back are each the one Not found, writing nothing", async () => {
    fresh();
    const before = everything();
    assert.equal((await offer("zach", "rowan", {}, { params: COMBINED })).status, 404);
    assert.equal((await answer("rowan", "yes", { params: { roundId: ROUND, intakeId: AGI } })).status, 404);
    assert.equal((await putBack("zach", "rowan", "", { params: COMBINED })).status, 404);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});
