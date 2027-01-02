/**
 * Four decisions about what the site says, held in place.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * 1. THE SITE DOES NOT PROMISE HOW OFTEN IT EMAILS. Both sign-up forms and the
 *    profile's notification grid described the newsletter and the event
 *    announcements as low frequency. Event announcements go out whenever an
 *    event is published, which in freshers' week is often, so the promise was
 *    one the society did not keep and had no way to. The phrase had been
 *    pasted into five places, which is how it would come back. Copy says what
 *    an email IS; it does not say how many there will be.
 *
 * 2. /resources IS HIDDEN FOR NOW. The page is being rewritten and the owner
 *    would rather nothing showed than what is there. A temporary redirect in
 *    next.config.ts takes over from the page without touching it, and nothing
 *    on the site links to it. TO BRING IT BACK: delete the /resources entry in
 *    next.config.ts, add an entry to src/layout/publicNav.ts, restore the link
 *    commented out in src/content/links.ts, and delete the second part of
 *    this file.
 *
 * 3. COPY A MEMBER READS NEVER NAMES THE OPERATOR'S TOOLS. A page that tells
 *    a person to "Enable Email/Password in the Firebase console" is giving an
 *    instruction for the one person who runs the project to everyone who does
 *    not. A fault on our side is reported to a member as a fault on our side
 *    and nothing else. Admin screens are the exception, and the whole of it:
 *    an admin IS the operator, and "edit the document in the Firebase
 *    console" is the right thing to tell one.
 *
 * 4. STUDENTS' UNION MEMBERSHIP IS EXPECTED AND NEVER BARS ANYBODY (the
 *    owner's standing rule, 2 Jan 2027). Nothing the site says makes it a
 *    condition of a place or of taking part. The course page form's example
 *    for its Membership part says so in the words the owner approved. What a
 *    course's lead types into that part is the lead's own, stored, and never
 *    read here.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const posix = (file) => relative(REPO_ROOT, file).split("\\").join("/");

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(entry)) yield full;
  }
}

/** Code with its comments gone and its strings kept: copy lives in strings. */
const copyOf = (file) => stripSource(readFileSync(file, "utf8"), { keepStrings: true });

describe("the site does not promise how often it emails", () => {
  // The published legal texts are frozen archives with their own guard, and
  // they make no such promise anyway.
  const FROZEN = "src/content/legal/";
  const PROMISE = /low[- ]?frequency|low[- ]?volume|infrequent(ly)? (email|update|message)|only (email|message) (you )?occasionally/i;

  test("no string or JSX text under src makes the promise", () => {
    const offenders = [];
    for (const file of walk(join(REPO_ROOT, "src"))) {
      const path = posix(file);
      if (path.startsWith(FROZEN)) continue;
      const hit = copyOf(file).match(PROMISE);
      if (hit) offenders.push(`${path}: "${hit[0]}"`);
    }
    assert.deepEqual(
      offenders,
      [],
      "Say what the email is, not how many there will be. Event announcements go out " +
        "whenever an event is published, so a promise of low volume is one nobody can keep.",
    );
  });

  test("the detector sees the phrase in copy and ignores it in a comment", () => {
    assert.match(stripSource('const d = "A round-up. Low frequency.";', { keepStrings: true }), PROMISE);
    assert.doesNotMatch(stripSource("// Low-volume use case; the race is benign\nconst x = 1;", { keepStrings: true }), PROMISE);
  });
});

describe("/resources is hidden for now", () => {
  test("a temporary redirect takes over from the page", () => {
    const config = stripSource(readFileSync(join(REPO_ROOT, "next.config.ts"), "utf8"), { keepStrings: true });
    assert.match(
      config,
      /source: "\/resources",\s*destination: "\/",\s*permanent: false/,
      "the redirect is missing, or is permanent. A 308 is cached by browsers for good, and this is meant to be undone.",
    );
  });

  test("the page it hides is still there to bring back", () => {
    assert.doesNotThrow(() => statSync(join(REPO_ROOT, "src/app/(public)/resources/page.tsx")));
  });

  test("nothing on the site links to it", () => {
    // A link to a page that redirects home bounces somebody back to where
    // they started. Comments are stripped, so the link commented out for the
    // restore does not count.
    const offenders = [];
    for (const file of walk(join(REPO_ROOT, "src"))) {
      const path = posix(file);
      if (path.startsWith("src/app/(public)/resources/")) continue;
      if (/["'`]\/resources["'`#?]/.test(copyOf(file))) offenders.push(path);
    }
    assert.deepEqual(offenders, []);
  });
});

describe("copy a member reads never names the operator's tools", () => {
  // Consoles and control panels only the project's operator can open. A phrase
  // goes here when it would be an instruction nobody reading it can follow.
  const OPERATOR_TOOL =
    /firebase console|firestore console|google cloud console|cloud console|secret manager|app hosting (console|backend|settings)|cloudflare (dashboard|account)|resend dashboard/i;

  // The only places an operator instruction belongs, each a tree that an
  // admin-only gate stands in front of. tests/no-admin-gating.test.mjs holds
  // the gate; this list holds the reason.
  const OPERATOR_SCREENS = {
    "src/features/admin/":
      "the components the admin area's pages render, and the mutations behind them; every one of those pages is role-gated",
  };
  // Lines written FOR the operator, in a place only the operator reads: the
  // server log, or the error a deployment raises while it is being set up.
  const OPERATOR_LOGS = {
    "src/app/api/scheduler/tick/route.ts":
      "a console.warn in the server log when the scheduler secret is not provisioned",
    "src/lib/recaptcha/server.ts":
      "a console.error at boot when a production backend has no reCAPTCHA secret",
    "src/lib/signedTokens.ts":
      "the error raised on a deployment that has no token secret, read by whoever is setting it up",
  };
  // Frozen archives with their own guard. A policy names its processors, which
  // is a different thing from telling the reader to go and operate one.
  const FROZEN = "src/content/legal/";

  test("no string or JSX text outside the admin area names one", () => {
    const offenders = [];
    for (const file of walk(join(REPO_ROOT, "src"))) {
      const path = posix(file);
      if (path.startsWith(FROZEN)) continue;
      if (Object.keys(OPERATOR_SCREENS).some((tree) => path.startsWith(tree))) continue;
      if (path in OPERATOR_LOGS) continue;
      const hit = copyOf(file).match(OPERATOR_TOOL);
      if (hit) offenders.push(`${path}: "${hit[0]}"`);
    }
    assert.deepEqual(
      offenders,
      [],
      "This copy can reach somebody who is not an admin. Say what has gone wrong for them " +
        "(\"isn't available right now\"), and put the instruction for the operator in a log line, " +
        "a guard, or an admin screen.",
    );
  });

  test("every exemption still exists and still holds copy that needs it", () => {
    // The other direction: an exemption nothing uses is one a later change
    // can hide behind.
    for (const tree of Object.keys(OPERATOR_SCREENS)) {
      const dir = join(REPO_ROOT, tree);
      assert.doesNotThrow(() => statSync(dir), `${tree} is exempt and no longer exists`);
      const uses = [...walk(dir)].some((file) => OPERATOR_TOOL.test(copyOf(file)));
      assert.ok(uses, `${tree} is exempt and nothing in it names an operator tool any more: remove the exemption`);
    }
    for (const path of Object.keys(OPERATOR_LOGS)) {
      const file = join(REPO_ROOT, path);
      assert.doesNotThrow(() => statSync(file), `${path} is exempt and no longer exists`);
      assert.match(copyOf(file), OPERATOR_TOOL, `${path} is exempt and no longer names an operator tool: remove the exemption`);
    }
  });

  test("an exempt log line is written to the log, not sent in a response", () => {
    // What makes each OPERATOR_LOGS entry safe is where the string goes. A
    // string handed to console or thrown is the operator's; one handed to a
    // response is the member's, whatever the file.
    for (const path of Object.keys(OPERATOR_LOGS)) {
      const code = copyOf(join(REPO_ROOT, path));
      for (const m of code.matchAll(new RegExp(OPERATOR_TOOL.source, "gi"))) {
        const before = code.slice(Math.max(0, m.index - 400), m.index);
        const opener = [...before.matchAll(/console\.(warn|error|info|log)\(|throw new Error\(|NextResponse\.json\(|new Response\(/g)].pop();
        assert.ok(opener, `${path}: could not tell where "${m[0]}" is sent`);
        assert.doesNotMatch(opener[0], /Response/, `${path}: "${m[0]}" is sent in a response`);
      }
    }
  });

  test("the detector sees the phrase in copy and ignores it in a comment", () => {
    assert.match(
      stripSource('const m = "Enable Email/Password in the Firebase console.";', { keepStrings: true }),
      OPERATOR_TOOL,
    );
    assert.doesNotMatch(
      stripSource("// so the Firebase Console stays scannable\nconst x = 1;", { keepStrings: true }),
      OPERATOR_TOOL,
    );
  });

  test("the provider-disabled sign-in error says only that sign-in is unavailable", () => {
    const copy = copyOf(join(REPO_ROOT, "src/auth/signInWithEmailPassword.ts"));
    const message = copy.match(/"auth\/operation-not-allowed":\s*"([^"]+)"/);
    assert.ok(message, "the provider-disabled error is no longer mapped to friendly copy");
    assert.doesNotMatch(message[1], /enable|console|provider|firebase/i);
  });
});

describe("Students' Union membership is expected and never bars anybody", () => {
  // Membership said to be a condition: something a person must be, hold or do before they may take part.
  const BODY = "(?:SU|Students[’']\\s*Union|society)";
  const CONDITION = new RegExp(
    [
      // "You must be an SU member", "you have to hold Students’ Union membership".
      `(must|need to|needs to|have to|has to|required to)\\s+(be|become|get|hold|have|buy)\\s+(an?\\s+)?${BODY}\\s+member(ship)?`,
      // "Membership is required.", with or without what it is membership of.
      `\\bmembership\\s+is\\s+(required|a\\s+condition|compulsory|mandatory|needed|essential|a\\s+requirement|a\\s+must)`,
      // "You’ll need SU membership", "this course requires society membership"; a question ("Do I need SU membership?") is not one.
      `(?<!\\b(?:do|does|did|will|would)\\s+(?:i|you|we|they|it|people)\\s+)\\b(need|needs|require|requires)\\s+(an?\\s+)?${BODY}\\s+membership`,
      // "You need to join the society", "you have to join the SU".
      `(must|need to|needs to|have to|has to)\\s+join\\s+the\\s+${BODY}`,
      // "Join the SU to take your place", "join the society first before you accept".
      `\\bjoin\\s+the\\s+${BODY}\\s+(first\\s+)?(to|before|in\\s+order\\s+to)\\s+(you\\s+)?(take|taking|keep|keeping|get|getting|hold|holding|accept|accepting|confirm|confirming|secure|securing|start|starting|join|joining|apply|applying)\\b`,
      // "Only society members can apply", "only open to SU members".
      `\\bonly\\s+(open\\s+to\\s+)?${BODY}\\s+members\\b`,
      // "SU members only", "for Students’ Union members only".
      `${BODY}[\\s-]+members?[\\s-]+only\\b`,
      // "Without SU membership you cannot take part."
      `\\bwithout\\s+(an?\\s+)?(${BODY}\\s+)?membership\\b[^.]{0,40}\\b(cannot|can[’']t|won[’']t\\s+be\\s+able|not\\s+be\\s+able|not\\s+eligible)`,
    ].join("|"),
    "i",
  );
  // The published legal texts are frozen archives with their own guard.
  const FROZEN = "src/content/legal/";

  test("no string or JSX text under src makes membership a condition", () => {
    const offenders = [];
    for (const file of walk(join(REPO_ROOT, "src"))) {
      const path = posix(file);
      if (path.startsWith(FROZEN)) continue;
      const hit = copyOf(file).match(CONDITION);
      if (hit) offenders.push(`${path}: "${hit[0]}"`);
    }
    assert.deepEqual(
      offenders,
      [],
      "Membership is expected and never bars anybody. Where a sentence says so, use the Membership example's words whole.",
    );
  });

  test("the detector sees a condition in copy, not the approved sentence, and ignores a comment", () => {
    for (const said of [
      "You must be an SU member to take a place.",
      "SU membership is required.",
      "You need to join the society first.",
      "Only society members can apply.",
      "You have to hold Students’ Union membership.",
      // The shapes a narrower detector let through, and their like.
      "Membership is required.",
      "SU members only",
      "You’ll need SU membership",
      "join the SU to take your place",
      "Places are for Students’ Union members only.",
      "This course requires society membership.",
      "You will need Students' Union membership to take part.",
      "Join the society first before you accept your place.",
      "You have to join the SU.",
      "Sessions are only open to SU members.",
      "SU-members-only sessions",
      "Without SU membership you cannot take part.",
      "Membership is a condition of your place.",
    ]) {
      assert.match(stripSource(`const m = ${JSON.stringify(said)};`, { keepStrings: true }), CONDITION, said);
    }
    for (const fine of [
      "We expect everyone who takes a place to join the society through the Students’ Union. Nobody is kept off a course for not being a member.",
      "We’d like everyone who takes part to get SU membership (£6 a year). It never stops you taking part.",
      // A question about membership, and the words around it on the site today, are not conditions.
      "Do I need SU membership?",
      "Membership must not affect the decision, and a reviewer who can see it cannot prove to themselves that it did not.",
      "Hide the paid-membership badge from reviewers",
      "Join on the SU site",
      "Your university email lets us match you to the SU’s membership list.",
    ]) {
      assert.doesNotMatch(stripSource(`const m = ${JSON.stringify(fine)};`, { keepStrings: true }), CONDITION, fine);
    }
    assert.doesNotMatch(stripSource("// you must be an SU member, it once said\nconst x = 1;", { keepStrings: true }), CONDITION);
  });
});
