/**
 * OFFERS OF A PLACE ON A COURSE THAT TAKES ITS OWN APPLICATIONS ARE HELD
 * WHILE THE HOSTING CONFIG SAYS SO (run via `npm test`).
 *
 * The hold is one server-only setting, `INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE`,
 * read in one function (`src/lib/applications/intakes/offerHold.ts`). Held:
 *
 *  1. THE TWO HOSTING FILES, read as text: the live site's says "true" and the
 *     staging site's says "false", each a RUNTIME value, so an edit to either
 *     cannot lose the hold or put it on the staging site. And every other
 *     production server of the site that a script or a workflow starts (the
 *     browser runners') is told "false", found by walking `scripts` and
 *     `.github`, both ways, with a red case.
 *  2. Held when "true"; in a production build, also held unless exactly
 *     "false", so a live build that never received the value, or received a
 *     mistyped one, holds; outside one, only "true" holds. A production build
 *     holding for want of a value says so once, without the value.
 *  3. EVERY CALLER OF THE OFFER'S SEND (the Accepted email's door,
 *     `sendIntakeOutcome`, and every function upstream of it) is in a
 *     registry: it asks the hold itself, or it says why it does not. Both
 *     ways, with a red case. The askers are exactly the registered ones.
 *  4. Through the real routes, as the intake's lead and as an admin, with the
 *     variable "true": a send of one, "Offer and send now", "Send n now" and
 *     sending an offer's email again each refuse an offer, with nothing
 *     written and nobody emailed, in the one sentence; Ready to send and the
 *     decide panel say it before the press with Send off. A reminder of an
 *     offer already sent, one or Remind everyone, is refused too, and beside
 *     an offer that was sent the sentence never says nothing was sent. A
 *     decision is still recorded, and a place given by hand still works.
 *     4b. An invitation, by Invite or by sending a suggestion of a course
 *     joined by invitation, and its email sent again, are held the same way.
 *  5. With the variable unset, the same press sends, exactly as before.
 */
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const VARIABLE = "INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE";
const HELD =
  "Offers for this course can’t go out yet. The offer carries the certificate’s rule, and that isn’t set for this course. Nothing was sent.";
/** Beside an offer that was sent (its email again, a reminder, its row): the same without "Nothing was sent." */
const HELD_SENT = "Offers for this course can’t go out yet. The offer carries the certificate’s rule, and that isn’t set for this course.";

const hold = (value) => {
  if (value === undefined) delete process.env[VARIABLE];
  else process.env[VARIABLE] = value;
};
/** The mode the build runs in, as Next sets it: "production" for `next build` and `next start`. */
const NODE_ENV_AT_START = process.env.NODE_ENV;
const mode = (value) => {
  if (value === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = value;
};
afterEach(() => {
  hold(undefined);
  mode(NODE_ENV_AT_START);
});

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

/**
 * Every file under `scripts` and `.github` that starts a production server of
 * the site, and the function whose environment it starts that server with. A
 * production build holds unless told "false", so each must say "false" there.
 */
const PRODUCTION_SERVERS = new Map([
  ["scripts/e2e/run.mjs", { env: "buildServerEnv", why: "the local server and the persona server, both started from this environment" }],
  ["scripts/run-e2e-emulators.mjs", { env: "siteEnv", why: "the emulator browser suite's build and server, both started from this environment" }],
]);
/** A script that spawns `next start`, or a workflow line (not a comment) that runs one. */
const startsServer = (path, text) =>
  /\.ya?ml$/.test(path) ? /^(?!\s*#).*\b(?:next start|npm (?:run )?start)\b/m.test(text) : /\[\s*["']start["']\s*,/.test(text);
const TOLD_FALSE = new RegExp(`\\b${VARIABLE}: "false",`);

/** Every script and workflow file under `scripts` and `.github`, by path, with its text. */
function startingFiles() {
  const out = new Map();
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      if (name === "node_modules") continue;
      const path = `${dir}/${name}`;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path);
      else if (/\.(mjs|cjs|js|sh|ya?ml)$/.test(name)) out.set(path, read(path));
    }
  };
  walk("scripts");
  walk(".github");
  return out;
}

/** The body of a top-level function, from its line to the first line that is only a closing brace. */
const bodyOf = (text, name) => {
  const at = text.indexOf(`function ${name}(`);
  return at === -1 ? "" : text.slice(at, text.indexOf("\n}\n", at) + 2);
};

function serverProblemsOf(tree) {
  const problems = [];
  const found = [...tree].filter(([path, text]) => startsServer(path, text)).map(([path]) => path);
  for (const path of found) if (!PRODUCTION_SERVERS.has(path)) problems.push(`${path} starts a production server and is not in the registry`);
  for (const [path, entry] of PRODUCTION_SERVERS) {
    if (!found.includes(path)) problems.push(`${path} is in the registry and no longer starts a production server`);
    if (!TOLD_FALSE.test(bodyOf(tree.get(path) ?? "", entry.env))) problems.push(`${path} does not tell its server "false" in ${entry.env}`);
  }
  return problems.sort();
}

describe("1b. every production server a script or a workflow starts is told \"false\"", () => {
  test("the tree", () => {
    assert.deepEqual(serverProblemsOf(startingFiles()), []);
  });
  test("the red case: a new server, and a runner that stopped saying \"false\", are each found", () => {
    const tree = startingFiles();
    tree.set(".github/workflows/somewhere.yml", "jobs:\n  a:\n    steps:\n      - run: npx next start -p 3200\n");
    tree.set("scripts/run-e2e-emulators.mjs", tree.get("scripts/run-e2e-emulators.mjs").replace(TOLD_FALSE, `${VARIABLE}: "true",`));
    assert.deepEqual(serverProblemsOf(tree), [
      ".github/workflows/somewhere.yml starts a production server and is not in the registry",
      'scripts/run-e2e-emulators.mjs does not tell its server "false" in siteEnv',
    ]);
  });
});

// ---------------------------------------------------------------------------
// 2, 3. The one function, and every caller of the offer's send
// ---------------------------------------------------------------------------

const made = makeWorld("__intakeOfferHold");
const { world, reset, call, formRoute, lib } = made;
const holdLib = await lib("applications", "intakes", "offerHold.ts");
const wordsLib = await lib("applications", "intakes", "certificateRuleWords.ts");

/** The once-per-process memory of the log line, cleared so a test sees its own first ask. */
const SAID = Symbol.for("naisi.offersWaitForCertificateRule.said");
const forgetSaid = () => delete globalThis[SAID];
const MISTYPED = ["TRUE", " true", "1", "", "ture", "False"];

describe("2. held when \"true\", and in a production build unless \"false\"", () => {
  test("the words", () => {
    assert.equal(wordsLib.OFFERS_WAIT_FOR_CERTIFICATE_RULE, HELD);
    assert.equal(wordsLib.SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE, HELD_SENT);
  });

  test("\"true\" holds, in a production build and outside one", (t) => {
    t.mock.method(console, "warn", () => {});
    for (const build of ["production", "development", undefined]) {
      mode(build);
      hold("true");
      assert.equal(holdLib.offersWaitForCertificateRule(), true, String(build));
    }
  });

  test("\"false\" holds nothing, in a production build and outside one", (t) => {
    t.mock.method(console, "warn", () => {});
    for (const build of ["production", "development", undefined]) {
      mode(build);
      hold("false");
      assert.equal(holdLib.offersWaitForCertificateRule(), false, String(build));
    }
  });

  test("absent in a production build: held", (t) => {
    t.mock.method(console, "warn", () => {});
    mode("production");
    hold(undefined);
    assert.equal(holdLib.offersWaitForCertificateRule(), true);
  });

  test("absent outside a production build: not held", () => {
    for (const build of ["development", "test", undefined]) {
      mode(build);
      hold(undefined);
      assert.equal(holdLib.offersWaitForCertificateRule(), false, String(build));
    }
  });

  test("a mistyped value in a production build: held; outside one: not held", (t) => {
    t.mock.method(console, "warn", () => {});
    for (const value of MISTYPED) {
      mode("production");
      hold(value);
      assert.equal(holdLib.offersWaitForCertificateRule(), true, JSON.stringify(value));
      mode(undefined);
      assert.equal(holdLib.offersWaitForCertificateRule(), false, JSON.stringify(value));
    }
  });

  test("a production build holding for want of a value says so once, naming the setting and never the value", (t) => {
    const lines = [];
    t.mock.method(console, "warn", (...args) => lines.push(args.join(" ")));
    forgetSaid();
    mode("production");
    hold(undefined);
    for (let i = 0; i < 3; i += 1) holdLib.offersWaitForCertificateRule();
    assert.equal(lines.length, 1, "absent: one line however often it is asked");
    assert.match(lines[0], new RegExp(`^\\[offers\\] ${VARIABLE} is not set in this production build`));
    hold("ture");
    for (let i = 0; i < 3; i += 1) holdLib.offersWaitForCertificateRule();
    assert.equal(lines.length, 2, "mistyped: one more line");
    assert.match(lines[1], /set to neither "true" nor "false"/);
    assert.doesNotMatch(lines[1], /ture/, "the value is never printed");
    for (const [build, value] of [["production", "true"], ["production", "false"], [undefined, undefined], [undefined, "ture"]]) {
      forgetSaid();
      mode(build);
      hold(value);
      holdLib.offersWaitForCertificateRule();
    }
    assert.equal(lines.length, 2, "nothing is said when the value is one of the two, or outside a production build");
    forgetSaid();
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
  ["src/lib/applications/intakes/decide/sendOne.ts", { asks: true, why: "sendDecision: every send of a decided place, Offer and send now, a second place, and a suggestion of a course joined by invitation (an invitation), asked inside its transaction before anything is written" }],
  ["src/lib/applications/intakes/decide/resend.ts", { asks: true, why: "sending a place's email again, or an invitation's a suggestion made, as at first; any other kind goes again as before" }],
  ["src/lib/applications/intakes/decide/sendAll.ts", { asks: false, why: "Send n now: each row is its own sendDecision, which asks, and a place's row is left as Ready to send says (placesBlocked)" }],
  ["src/lib/applications/intakes/decide/withdraw.ts", { asks: false, why: "a withdrawal of an offer already sent: not held, so one sent on the staging site stays workable" }],
  ["src/lib/applications/intakes/decide/remind.ts", { asks: true, why: "a reminder of an offer already sent, one or Remind everyone: the offer's email with a line above it, asked before the claim" }],
  ["src/lib/applications/intakes/decide/moreTime.ts", { asks: false, why: "more time on an offer already sent: not held" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send/route.ts", { asks: false, why: "the send of one and Offer and send now: through sendDecision, which asks" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send-all/route.ts", { asks: false, why: "Send n now: through sendAllReady, whose every send is sendDecision" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/resend/route.ts", { asks: false, why: "sending an email again: through resendDecisionEmail, which asks of a place" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/interview/route.ts", { asks: false, why: "an interview's email: no offer of a place" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/invite/route.ts", { asks: false, why: "an invitation to a course joined by invitation: through inviteToIntake, which asks before its plan" }],
  ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/reverse/route.ts", { asks: false, why: "a reversal's message: no offer of a place" }],
]);

/** Who asks the hold, and why. */
const ASKERS = new Map([
  ["src/lib/applications/intakes/decide/sendOne.ts", "the send of a place"],
  ["src/lib/applications/intakes/decide/resend.ts", "a place's email sent again, and an invitation's a suggestion made"],
  ["src/lib/applications/intakes/decide/remind.ts", "a reminder of an offer, and Remind everyone when it reaches anybody about their place"],
  ["src/lib/applications/intakes/decide/invite.ts", "an invitation to a course joined by invitation (the invite route), accepted on the person's own page, so an offer of a place"],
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
    tree.set("src/lib/applications/intakes/decide/moreTime.ts", `${tree.get("src/lib/applications/intakes/decide/moreTime.ts")}\nconst x = offersWaitForCertificateRule();`);
    assert.deepEqual(problemsOf(tree), [
      "src/lib/applications/intakes/decide/moreTime.ts asks the hold and is not in the registry of askers",
      "src/lib/applications/intakes/decide/moreTime.ts asks the hold and is registered as not asking",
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
const remindLib = await lib("applications", "intakes", "decide", "remind.ts");

for (const [uid, name] of [["cora", "Cora Hale"]]) CAST[uid] = CAST[uid] ?? session(uid, "member", false, name);
const NAMES = { bea: "Bea Thornfield", ines: "Ines Pellworth" };
const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-hold@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date("2027-01-14T09:40:00Z"),
  afterDeadline: false, createdAt: new Date("2027-01-11T09:40:00Z"), updatedAt: new Date("2027-01-14T09:40:00Z"),
});
const seed = () => {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = {
    termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
    emailTests: Object.fromEntries(["accept", "not-this-time"].map((kind) => [kind, { byUid: "tess", at: new Date(), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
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

    test(`${who}: an offer already sent is neither sent again nor reminded, and its row never says nothing was sent`, async () => {
      reset(seed());
      await decide(who, "bea", accept);
      world.mailFate = () => "suppressed";
      assert.equal((await call(who, sendRoute.POST, P(), { body: { uid: "bea" } })).status, 200, "sent on a site that does not hold");
      world.mailFate = null;
      world.mail.length = 0;
      hold("true");
      const view = await ready(who);
      assert.deepEqual(view.body.emailNotSent.map((row) => [row.uid, row.notTheirs]), [["bea", HELD_SENT]], "no Send again button, the sentence instead");
      assert.doesNotMatch(HELD_SENT, /Nothing was sent/);
      const before = everything();
      const again = await call(who, resendRoute.POST, P(), { body: { uid: "bea" } });
      assert.deepEqual([again.status, again.body.error], [409, HELD_SENT]);
      const reminded = await call(who, remindRoute.POST, P(), { body: { uid: "bea" } });
      assert.deepEqual([reminded.status, reminded.body.error], [409, HELD_SENT], "a reminder is the offer's email with a line above it");
      assert.equal(everything(), before, "nothing written, no reminder claimed");
      assert.equal(world.mail.length, 0);
      hold(undefined);
      const goes = await call(who, remindRoute.POST, P(), { body: { uid: "bea" } });
      assert.deepEqual([goes.status, world.mail.length], [200, 1], "not held, the same reminder goes");
    });

    test(`${who}: Remind everyone who hasn't answered is held when it reaches anybody about their place`, async () => {
      reset(seed());
      await decide(who, "bea", accept);
      assert.equal((await call(who, sendRoute.POST, P(), { body: { uid: "bea" } })).status, 200);
      world.mail.length = 0;
      const later = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
      hold("true");
      const before = everything();
      const refused = await remindLib.remindEveryone(world.db, CAST[who], TERM, INTAKE, { hours: 24, emails: 1 }, later);
      assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, HELD_SENT]);
      assert.equal(everything(), before, "nothing written");
      assert.equal(world.mail.length, 0);
      hold(undefined);
      const done = await remindLib.remindEveryone(world.db, CAST[who], TERM, INTAKE, { hours: 24, emails: 1 }, later);
      assert.deepEqual([done.ok, done.value?.emailed], [true, 1], "not held, the same press reaches the one person");
    });
  }

  test("in a production build with no value at all, a send of one refuses the same way", async (t) => {
    t.mock.method(console, "warn", () => {});
    reset(seed());
    await decide("tess", "bea", accept);
    mode("production");
    hold(undefined);
    const before = everything();
    const refused = await call("tess", sendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([refused.status, refused.body.error], [409, HELD]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0);
  });

  test("a place given by hand still works", async () => {
    reset(seed());
    hold("true");
    const added = await call("zach", addRoute.POST, P(), { body: { uid: "cora", groupId: null, email: false } });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(world.db.read(appPath("cora")).via, "hand");
  });

  test("the screen: a second place's button is off while held, and the decide panel's Send now goes by the blocked sentence", () => {
    const screen = read("src/features/applications/intakeReview/ReadyToSendScreen.tsx");
    assert.match(screen, /disabled=\{view\.offersHeld && \(row\.outcome === "accept" \|\| row\.secondPlaceInvitation\)\}\s+aria-label=\{`Write the second-place message to \$\{row\.name\}`\}/);
    // The sentence at the top is said for any row it holds back, an invitation's included.
    assert.match(screen, /\{view\.placesBlocked && view\.ready\.some\(\(row\) => row\.blocked === view\.placesBlocked\) \? \(/);
    const panel = read("src/features/applications/intakeReview/DecidePanel.tsx");
    assert.match(panel, /disabled=\{busy \|\| offerBlocked !== null \|\| panel\.offer\.untested !== null\}/);
    assert.match(panel, /offerBlocked \? \(\s*<p className=\{review\.error\}>\{offerBlocked\}<\/p>/);
  });
});

// An invitation is accepted on the person's own page, so it is an offer of a place: held too.
const inviteRoute = await formRoute("programmes", "[programmeId]", "decide", "invite");
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
/** The other intake takes people by invitation only, its Invitation tested, and nobody holds a place anywhere. */
const invitationSeed = () => {
  const base = seed();
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
  base[settingsPath(INTAKE_TWO)] = {
    termId: TERM, intakeId: INTAKE_TWO, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
    emailTests: { invitation: { byUid: "nadia", at: new Date(), wording: testLib.outcomeWordingFingerprint("invitation", { outcomeWording: {} }) } },
  };
  return base;
};
const suggestTwo = { kind: "decide", outcome: "suggest", suggestedIntakeId: INTAKE_TWO };
const inviteOn = (who, intakeId, uid) => call(who, inviteRoute.POST, { roundId: TERM, programmeId: intakeId }, { body: { uid } });

describe("4b. with the variable \"true\", an invitation is held as a place is", () => {
  for (const who of ["nadia", "zach"]) {
    test(`${who}: Invite on a course joined by invitation refuses with nothing written and nobody emailed`, async () => {
      reset(invitationSeed());
      hold("true");
      const before = everything();
      const refused = await inviteOn(who, INTAKE_TWO, "cora");
      assert.deepEqual([refused.status, refused.body.error], [409, HELD]);
      assert.equal(everything(), before, "nothing written");
      assert.equal(world.db.read(appPath("cora", INTAKE_TWO)), undefined);
      assert.equal(world.mail.length, 0);
    });
  }

  test("Invite on a course that takes applications by its form is still told there is nobody to invite", async () => {
    reset(invitationSeed());
    hold("true");
    const refused = await inviteOn("tess", INTAKE, "cora");
    assert.equal(refused.status, 409);
    assert.notEqual(refused.body.error, HELD);
  });

  test("a suggestion of a course joined by invitation: Ready to send holds its row, Send refuses, and Send n now leaves it", async () => {
    reset(invitationSeed());
    await decide("zach", "bea", suggestTwo);
    await decide("zach", "ines", { kind: "decide", outcome: "not-this-time" });
    hold("true");
    const view = await ready("zach");
    assert.equal(view.status, 200);
    const row = view.body.ready.find((each) => each.uid === "bea");
    assert.deepEqual([row.kind, row.blocked], ["invitation", HELD]);
    assert.equal(view.body.placesBlocked, HELD, "the sentence said once at the top");
    assert.equal(view.body.sendable, 1, "only the row that is not an offer");
    const before = everything();
    const refused = await call("zach", sendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([refused.status, refused.body.error], [409, HELD]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined, "no invitation made");
    const all = await call("zach", sendAllRoute.POST, P(), { body: { uids: ["bea", "ines"] } });
    assert.deepEqual([all.body.sent, all.body.skipped, all.body.firstRefusal], [1, 1, HELD]);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined);
    assert.deepEqual(world.mail.map((mail) => mail.to), ["ines-hold@example.com"]);
  });

  test("an invitation a suggestion made, whose email did not go, is not sent again: the sentence instead", async () => {
    reset(invitationSeed());
    await decide("zach", "bea", suggestTwo);
    world.mailFate = () => "suppressed";
    assert.equal((await call("zach", sendRoute.POST, P(), { body: { uid: "bea" } })).status, 200, "sent on a site that does not hold");
    world.mailFate = null;
    world.mail.length = 0;
    hold("true");
    const view = await ready("zach");
    assert.deepEqual(view.body.emailNotSent.map((each) => [each.uid, each.notTheirs]), [["bea", HELD_SENT]]);
    const before = everything();
    const again = await call("zach", resendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([again.status, again.body.error], [409, HELD_SENT]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0);
  });

  test("with the variable \"false\", the same invitation goes", async () => {
    reset(invitationSeed());
    hold("false");
    const done = await inviteOn("nadia", INTAKE_TWO, "cora");
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    assert.equal(world.db.read(appPath("cora", INTAKE_TWO)).result.outcome, "invitation");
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
