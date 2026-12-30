/**
 * OFFERS OF A PLACE ON A COURSE THAT TAKES ITS OWN APPLICATIONS ARE HELD
 * WHILE THE HOSTING CONFIG SAYS SO (run via `npm test`).
 *
 * The hold is one server-only setting, `INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE`,
 * read in one function (`src/lib/applications/intakes/offerHold.ts`). Held:
 *
 *  1. THE TWO HOSTING FILES, read as text: the live site's says "true" and the
 *     staging site's says "false", each a RUNTIME value, so an edit to either
 *     cannot lose the hold or put it on the staging site.
 *  2. Held only by the exact string "true": unset, "false", "TRUE" and " true"
 *     hold nothing.
 *  3. EVERY CALLER OF THE OFFER'S SEND (the Accepted email's door,
 *     `sendIntakeOutcome`, and every function upstream of it) is in a
 *     registry: it asks the hold itself, or it says why it does not. Both
 *     ways, with a red case. The askers are exactly the registered ones.
 *  4. Through the real routes, as the intake's lead and as an admin, with the
 *     variable "true": a send of one, "Offer and send now", "Send n now" and
 *     sending an offer's email again each refuse an offer, with nothing
 *     written and nobody emailed, in the one sentence; Ready to send and the
 *     decide panel say it before the press with Send off. A reminder of an
 *     offer already sent still goes, a decision is still recorded, and a
 *     place given by hand still works.
 *  5. With the variable unset, the same press sends, exactly as before.
 */
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const VARIABLE = "INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE";
const HELD =
  "Offers for this course can’t go out yet. The offer carries the certificate’s rule, and that isn’t set for this course. Nothing was sent.";

const hold = (value) => {
  if (value === undefined) delete process.env[VARIABLE];
  else process.env[VARIABLE] = value;
};
afterEach(() => hold(undefined));

// ---------------------------------------------------------------------------
// 1. The two hosting files
// ---------------------------------------------------------------------------

/** The entry a hosting file declares for one variable, as text: its value and its availability. */
function declared(file, variable) {
  const text = read(file);
  const at = text.indexOf(`  - variable: ${variable}\n`);
  if (at === -1) return null;
  const block = text.slice(at).split("\n").slice(1, 3);
  return {
    value: /^\s{4}value: (.*)$/.exec(block[0] ?? "")?.[1] ?? null,
    availability: /^\s{4}availability: (.*)$/.exec(block[1] ?? "")?.[1] ?? null,
    times: text.split(`variable: ${variable}\n`).length - 1,
  };
}

describe("1. the hosting files hold the setting: on for the live site, off for the staging site", () => {
  test("apphosting.yaml says \"true\", at runtime only, once", () => {
    assert.deepEqual(declared("apphosting.yaml", VARIABLE), { value: '"true"', availability: "[RUNTIME]", times: 1 });
  });
  test("apphosting.dev.yaml says \"false\", at runtime only, once", () => {
    assert.deepEqual(declared("apphosting.dev.yaml", VARIABLE), { value: '"false"', availability: "[RUNTIME]", times: 1 });
  });
  test("it is never a browser's: no NEXT_PUBLIC_ name, and no other file of the site reads it", () => {
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(relative(ROOT, path).split("\\").join("/"));
      }
    };
    walk(join(ROOT, "src"));
    assert.deepEqual(files.filter((path) => read(path).includes(VARIABLE)), ["src/lib/applications/intakes/offerHold.ts"]);
    assert.match(read("src/lib/applications/intakes/offerHold.ts"), /^import "server-only";/);
    assert.doesNotMatch(read("apphosting.yaml") + read("apphosting.dev.yaml"), new RegExp(`NEXT_PUBLIC_${VARIABLE}`));
  });
});

// ---------------------------------------------------------------------------
// 2, 3. The one function, and every caller of the offer's send
// ---------------------------------------------------------------------------

const made = makeWorld("__intakeOfferHold");
const { world, reset, call, formRoute, lib } = made;
const holdLib = await lib("applications", "intakes", "offerHold.ts");
const wordsLib = await lib("applications", "intakes", "certificateRuleWords.ts");

describe("2. held only by the exact string \"true\"", () => {
  test("each value", () => {
    assert.equal(wordsLib.OFFERS_WAIT_FOR_CERTIFICATE_RULE, HELD);
    for (const [value, held] of [[undefined, false], ["false", false], ["TRUE", false], [" true", false], ["1", false], ["", false], ["true", true]]) {
      hold(value);
      assert.equal(holdLib.offersWaitForCertificateRule(), held, String(value));
    }
  });
});

/** Every .ts and .tsx file under src, with its comments taken out. */
function sources() {
  const out = new Map();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name)) {
        out.set(relative(ROOT, path).split("\\").join("/"), readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1"));
      }
    }
  };
  walk(join(ROOT, "src"));
  return out;
}

/** The offer's send, and every function upstream of it that a press reaches. A definition is not a call. */
const SENDS = /(?<!function )\b(?:sendIntakeOutcome|deliverSentDecision|sendDecision|resendDecisionEmail|sendAllReady)\(/;
const ASKS = /(?<!function )\boffersWaitForCertificateRule\(/;

/** Each caller, and whether it asks the hold itself; a reason either way. */
const CALLERS = new Map([
  ["src/lib/applications/intakes/decide/sendOne.ts", { asks: true, why: "sendDecision: every send of a decided place, Offer and send now and a second place, asked inside its transaction before anything is written" }],
  ["src/lib/applications/intakes/decide/resend.ts", { asks: true, why: "sending a place's email again, as at first; any other kind goes again as before" }],
  ["src/lib/applications/intakes/decide/sendAll.ts", { asks: false, why: "Send n now: each row is its own sendDecision, which asks, and a place's row is left as Ready to send says (placesBlocked)" }],
  ["src/lib/applications/intakes/decide/withdraw.ts", { asks: false, why: "a withdrawal of an offer already sent: not held, so one sent on the staging site stays workable" }],
  ["src/lib/applications/intakes/decide/remind.ts", { asks: false, why: "a reminder of an offer already sent: not held" }],
  ["src/lib/applications/intakes/decide/moreTime.ts", { asks: false, why: "more time on an offer already sent: not held" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send/route.ts", { asks: false, why: "the send of one and Offer and send now: through sendDecision, which asks" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send-all/route.ts", { asks: false, why: "Send n now: through sendAllReady, whose every send is sendDecision" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/resend/route.ts", { asks: false, why: "sending an email again: through resendDecisionEmail, which asks of a place" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/interview/route.ts", { asks: false, why: "an interview's email: no offer of a place" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/invite/route.ts", { asks: false, why: "an invitation to a course joined by invitation: not the Accepted email" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/reverse/route.ts", { asks: false, why: "a reversal's message: no offer of a place" }],
]);

/** Who asks the hold, and why. */
const ASKERS = new Map([
  ["src/lib/applications/intakes/decide/sendOne.ts", "the send of a place"],
  ["src/lib/applications/intakes/decide/resend.ts", "a place's email sent again"],
  ["src/lib/applications/intakes/decide/read.ts", "Ready to send and the decide panel, which say the sentence beside a Send that is off"],
]);

/** Every way the found callers and askers differ from the registries. */
function problemsOf(tree) {
  const problems = [];
  const callers = [...tree].filter(([path, text]) => SENDS.test(text) && path !== "src/lib/email/intakeOutcome.ts").map(([path]) => path);
  for (const path of callers) if (!CALLERS.has(path)) problems.push(`${path} reaches the offer's send and is not in the registry`);
  for (const [path, entry] of CALLERS) {
    if (!callers.includes(path)) problems.push(`${path} is in the registry and no longer reaches the offer's send`);
    if (entry.why.trim().length < 20) problems.push(`${path} has no reason`);
    const text = tree.get(path) ?? "";
    if (entry.asks && !ASKS.test(text)) problems.push(`${path} is registered as asking the hold and does not`);
    if (!entry.asks && ASKS.test(text)) problems.push(`${path} asks the hold and is registered as not asking`);
  }
  const askers = [...tree].filter(([path, text]) => ASKS.test(text) && path !== "src/lib/applications/intakes/offerHold.ts").map(([path]) => path);
  for (const path of askers) if (!ASKERS.has(path)) problems.push(`${path} asks the hold and is not in the registry of askers`);
  for (const path of ASKERS.keys()) if (!askers.includes(path)) problems.push(`${path} is a registered asker and no longer asks`);
  return problems.sort();
}

describe("3. every caller of the offer's send asks the hold, or says why it does not", () => {
  test("the tree", () => {
    assert.deepEqual(problemsOf(sources()), []);
  });

  test("the red case: a new caller, an asker that stopped asking, and a caller that asks unregistered are each found", () => {
    const tree = sources();
    tree.set("src/lib/somewhere/newSend.ts", "export const go = (db) => sendIntakeOutcome({ kind: 'accept' });");
    tree.set("src/lib/applications/intakes/decide/resend.ts", tree.get("src/lib/applications/intakes/decide/resend.ts").replaceAll("offersWaitForCertificateRule()", "false"));
    tree.set("src/lib/applications/intakes/decide/remind.ts", `${tree.get("src/lib/applications/intakes/decide/remind.ts")}\nconst x = offersWaitForCertificateRule();`);
    assert.deepEqual(problemsOf(tree), [
      "src/lib/applications/intakes/decide/remind.ts asks the hold and is not in the registry of askers",
      "src/lib/applications/intakes/decide/remind.ts asks the hold and is registered as not asking",
      "src/lib/applications/intakes/decide/resend.ts is a registered asker and no longer asks",
      "src/lib/applications/intakes/decide/resend.ts is registered as asking the hold and does not",
      "src/lib/somewhere/newSend.ts reaches the offer's send and is not in the registry",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 4, 5. Through the real routes
// ---------------------------------------------------------------------------

const decideRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");
const resendRoute = await formRoute("programmes", "[programmeId]", "decide", "resend");
const remindRoute = await formRoute("programmes", "[programmeId]", "decide", "remind");
const addRoute = await formRoute("programmes", "[programmeId]", "people", "add");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");

for (const [uid, name] of [["cora", "Cora Hale"]]) CAST[uid] = CAST[uid] ?? session(uid, "member", false, name);
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho" };
const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-hold@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date("2027-01-13T10:00:00Z"),
  afterDeadline: false, createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
});
const seed = () => {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = {
    termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
    emailTests: Object.fromEntries(["accept", "not-this-time"].map((kind) => [kind, { byUid: "zach", at: new Date(), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
  };
  base["users/cora"] = userDoc(CAST.cora);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return base;
};
const accept = { kind: "decide", outcome: "accept" };
const decide = (who, uid, body) => call(who, decideRoute.PUT, P({ uid }), { body });
const ready = (who) => call(who, readyRoute.GET, P());
/** Everything stored, as text, so "nothing written" is a comparison of the whole store. */
const everything = () => JSON.stringify(made.everything());

describe("4. with the variable \"true\", every send of an offer refuses, and the pages say so first", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who}: a send of one and Offer and send now refuse with nothing written and nobody emailed`, async () => {
      reset(seed());
      assert.equal((await decide(who, "bea", accept)).status, 200, "a decision is still recorded");
      hold("true");
      const before = everything();
      for (const body of [{ uid: "bea" }, { uid: "ines", offerNow: true }]) {
        const refused = await call(who, sendRoute.POST, P(), { body });
        assert.deepEqual([refused.status, refused.body.error], [409, HELD], JSON.stringify(body));
      }
      assert.equal(everything(), before, "nothing written");
      assert.equal(world.db.read(appPath("bea")).result, undefined);
      assert.equal(world.mail.length, 0);
    });

    test(`${who}: Ready to send says it before the press, Send is off, and Send n now leaves the place and sends the rest`, async () => {
      reset(seed());
      await decide(who, "bea", accept);
      await decide(who, "ines", { kind: "decide", outcome: "not-this-time" });
      hold("true");
      const view = await ready(who);
      assert.equal(view.status, 200);
      assert.equal(view.body.offersHeld, true);
      assert.equal(view.body.placesBlocked, HELD);
      assert.equal(view.body.ready.find((row) => row.uid === "bea").blocked, HELD);
      assert.equal(view.body.ready.find((row) => row.uid === "ines").blocked, null);
      assert.equal(view.body.sendable, 1, "only the row that is not an offer");
      const all = await call(who, sendAllRoute.POST, P(), { body: { uids: ["bea", "ines"] } });
      assert.equal(all.status, 200);
      assert.deepEqual([all.body.sent, all.body.skipped, all.body.firstRefusal], [1, 1, HELD]);
      assert.equal(world.db.read(appPath("bea")).result, undefined, "the place is left where it was");
      assert.deepEqual(world.mail.map((mail) => mail.to), ["ines-hold@example.com"]);
    });

    test(`${who}: the decide panel turns Send now off with the sentence beside it`, async () => {
      reset(seed());
      hold("true");
      const panel = await call(who, decideRoute.GET, P({ uid: "bea" }));
      assert.equal(panel.status, 200);
      assert.equal(panel.body.panel.offer.blocked, HELD);
      assert.equal(panel.body.panel.offer.blockedWithGroup, HELD);
    });

    test(`${who}: an offer's email sent again refuses; a reminder of an offer already sent still goes`, async () => {
      reset(seed());
      await decide(who, "bea", accept);
      world.mailFate = () => "suppressed";
      assert.equal((await call(who, sendRoute.POST, P(), { body: { uid: "bea" } })).status, 200, "sent on a site that does not hold");
      world.mailFate = null;
      world.mail.length = 0;
      hold("true");
      const view = await ready(who);
      assert.deepEqual(view.body.emailNotSent.map((row) => [row.uid, row.notTheirs]), [["bea", HELD]], "no Send again button, the sentence instead");
      const before = everything();
      const again = await call(who, resendRoute.POST, P(), { body: { uid: "bea" } });
      assert.deepEqual([again.status, again.body.error], [409, HELD]);
      assert.equal(everything(), before, "nothing written");
      assert.equal(world.mail.length, 0);
      const reminded = await call(who, remindRoute.POST, P(), { body: { uid: "bea" } });
      assert.equal(reminded.status, 200, JSON.stringify(reminded.body));
      assert.equal(world.mail.length, 1, "the reminder went");
    });
  }

  test("a place given by hand still works", async () => {
    reset(seed());
    hold("true");
    const added = await call("zach", addRoute.POST, P(), { body: { uid: "cora", groupId: null, email: false } });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(world.db.read(appPath("cora")).via, "hand");
  });

  test("the screen: a second place's button is off while held, and the decide panel's Send now goes by the blocked sentence", () => {
    const screen = read("src/features/applications/intakeReview/ReadyToSendScreen.tsx");
    assert.match(screen, /disabled=\{view\.offersHeld && row\.outcome === "accept"\}\s+aria-label=\{`Write the second-place message to \$\{row\.name\}`\}/);
    const panel = read("src/features/applications/intakeReview/DecidePanel.tsx");
    assert.match(panel, /disabled=\{busy \|\| offerBlocked !== null \|\| panel\.offer\.untested !== null\}/);
    assert.match(panel, /offerBlocked \? \(\s*<p className=\{review\.error\}>\{offerBlocked\}<\/p>/);
  });
});

describe("5. with the variable unset, nothing is held", () => {
  test("Ready to send says so, and the same press sends", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const view = await ready("tess");
    assert.deepEqual([view.body.offersHeld, view.body.placesBlocked], [false, null]);
    const done = await call("tess", sendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
  });
});
