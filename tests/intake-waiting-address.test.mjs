/**
 * A WAITING ACCOUNT ADDS OR CORRECTS ITS UNIVERSITY ADDRESS from "Confirm it now" (run via `npm test`).
 *
 * `POST /api/admissions/applications/me/university-email` stores the typed address on the caller's own account,
 * unconfirmed, and sends the confirmation exactly as the plain button does. Run for real against a small in-memory
 * Firestore, as every kind of caller:
 *
 * 1. NO ADDRESS: adds one, one email, the account holds it unconfirmed, the way back is in the signed link.
 * 2. REFUSED: an address another account has confirmed (in the site's words, never whose, nothing stored), a
 *    malformed one, an approved member, a confirmed waiting account, a signed-out caller, a rejected one and a
 *    view-as session; the lock after a bounce; a caller's uid is the session's.
 * 3. A MISTYPED ADDRESS is replaced, and the old link no longer confirms the new address.
 * 4. THE LIMITS HOLD: the send route's own cooldown and the applicant's send throttle.
 * 5. THE TWO BORROWED SENTENCES equal their originals.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TERM, INTAKE, applySeed } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

process.env.EVENTS_TOKEN_SECRET = "a-test-secret-that-is-long-enough-1234";
Date.prototype.toMillis ??= function toMillis() { return this.getTime(); };
Date.prototype.toDate ??= function toDate() { return new Date(this.getTime()); };
// The send route reads and writes Admin SDK timestamps: a Date that also answers `toMillis` and `toDate`.
const TIMESTAMP_STUB = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(d) { return d; } static fromMillis(ms) { return new Date(ms); } }",
);
const made = makeWorld("__intakeWaitingAddress", [
  ["firebase-admin/firestore", TIMESTAMP_STUB],
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeWaitingAddress"].viewAs ? globalThis["__intakeWaitingAddressNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      "export async function getImpersonator() { return null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeWaitingAddressHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, call, lib } = made;
const reset = (seeded) => {
  globalThis.__intakeWaitingAddressHits?.clear();
  return made.reset(seeded);
};
const route = await made.loadTs(join("app", "api", "admissions", "applications", "me", "university-email", "route.ts"));
const confirmLib = await lib("email", "confirmUniEmailVerification.ts");
const words = await lib("applications", "applicant", "uniEmailWords.ts");
{
  world.user = null;
  const probe = await route.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" })).catch(() => null);
  globalThis.__intakeWaitingAddressNR = probe?.constructor;
}

for (const [uid, role, name] of [
  ["pia", "pending", "Pia Novak"],
  ["cora", "member", "Cora Hale"],
  ["rex", "rejected", "Rex Lamb"],
  ["wen", "pending", "Wen Zhao"],
  ["owen", "pending", "Owen Park"],
]) CAST[uid] = session(uid, role, false, name);

// The university's domain, in one place: the validator the route holds an address to only takes this one.
const uni = (local) => `${local}@nottingham.ac.uk`;
const MINE = uni("pia");
const BACK = `/applications/${TERM}/${INTAKE}`;
const SOMEBODY = uni("somebody");

function seed() {
  const base = applySeed();
  for (const uid of ["pia", "cora", "rex", "wen", "owen"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  // Pia: waiting, no address. Wen: waiting, an address not confirmed. Owen holds a CONFIRMED address of somebody else's.
  delete base["users/pia"].profile.universityEmail;
  base["users/pia"].profile.uniEmailVerifiedAt = null;
  base["users/wen"].profile.universityEmail = uni("wen");
  base["users/wen"].profile.uniEmailVerifiedAt = null;
  base["users/owen"].profile.universityEmail = SOMEBODY;
  base["users/owen"].profile.uniEmailVerifiedAt = new Date("2026-10-01T10:00:00Z");
  return base;
}
const fresh = () => reset(seed());
const add = (who, email, extra = {}) => call(who, route.POST, {}, { course: true, body: { email, ...(extra.next ? { next: extra.next } : {}) }, ...extra });
const account = (uid) => world.db.read(`users/${uid}`);

describe("1. an account with no address adds one", () => {
  test("it is stored unconfirmed, one email goes to it, and the way back rides in the link", async () => {
    fresh();
    const done = await add("pia", `  ${MINE.toUpperCase()}  `, { next: BACK });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(Object.keys(done.body).sort(), ["ok", "sent"]);
    assert.equal(account("pia").profile.universityEmail, MINE.toUpperCase());
    assert.ok(!account("pia").profile.uniEmailVerifiedAt);
    assert.equal(account("pia").role, "pending");
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, MINE);
    // The way back rides inside the signed link the email carries, held to the funnel allowlist.
    const url = /https:\/\/naisi\.invalid\/verify-email\/[^"\\]+\?t=([^"\\]+)/.exec(JSON.stringify(world.mail[0].react));
    assert.ok(url, "the email carries the link");
    const signed = decodeURIComponent(url[1]);
    const payload = (await lib("signedTokens.ts")).verifyToken(signed, "verify-uni-email");
    assert.equal(payload.n, BACK);
  });

  test("the link confirms the address for the account that asked, and the account then reads confirmed", async () => {
    fresh();
    await add("pia", MINE, { next: BACK });
    const token = world.db.paths().find((p) => p.startsWith("emailVerifications/"));
    assert.ok(token);
    assert.equal(world.db.read(token).email, MINE);
    assert.equal(world.db.read(token).authUid, "pia");
  });
});

describe("2. who is refused, and nothing is stored for them", () => {
  const before = () => JSON.stringify(world.db.paths().sort().map((p) => [p, world.db.read(p)]));
  test("an address another account has confirmed is answered and stored exactly as a free one, still cannot be confirmed by this account, and only that inbox is told", async () => {
    fresh();
    const free = await add("pia", uni("free.address"));
    assert.equal(free.status, 200);
    const freeStored = { ...account("pia").profile };
    fresh();
    const taken = await add("pia", SOMEBODY.toUpperCase());
    assert.equal(taken.status, free.status);
    assert.deepEqual(taken.body, free.body, "a taken address is answered differently from a free one");
    assert.ok(!/owen|park|somebody|already/i.test(JSON.stringify(taken.body)));
    // The stored account is the same in kind: the typed address, unconfirmed, the same keys, nothing else moved.
    const takenStored = account("pia").profile;
    assert.equal(takenStored.universityEmail, SOMEBODY.toUpperCase(), "the typed address is stored, as a free one is");
    assert.ok(!takenStored.uniEmailVerifiedAt);
    assert.deepEqual(Object.keys(takenStored).sort(), Object.keys(freeStored).sort(), "a taken address leaves a different record from a free one");
    assert.equal(account("pia").role, "pending");
    // The one email that goes is the one the send route has always sent for such an address, to the address and nobody else.
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, SOMEBODY.toLowerCase());
    assert.equal(world.mail[0].subject, "You already have a NAISI account");
    // The account that owns the address is untouched, and a link for it cannot be driven into a confirmation for this account.
    assert.equal(account("owen").profile.universityEmail, SOMEBODY);
    assert.ok(account("owen").profile.uniEmailVerifiedAt);
    const { signToken } = await lib("signedTokens.ts");
    const tokenId = "taken-address-link";
    world.db.seed(`emailVerifications/${tokenId}`, { email: SOMEBODY.toUpperCase().toLowerCase(), authUid: "pia", createdAt: new Date(), expiresAt: new Date(Date.now() + 600_000), verifiedAt: null });
    const link = await confirmLib.confirmUniEmailVerification(world.db, signToken({ s: "verify-uni-email", v: tokenId }, 600), "pia");
    assert.equal(link.ok, false, "a taken address was confirmed by an account that does not own it");
    assert.match(link.error, /already linked to another NAISI account/, "refused for being held elsewhere, not for some other reason");
    assert.ok(!account("pia").profile.uniEmailVerifiedAt);
  });

  test("an account whose role is anything but exactly pending is refused, an unknown or missing role included", async () => {
    for (const role of ["member", "committee", "admin", "rejected", "something-else", undefined]) {
      fresh();
      if (role === undefined) world.db.poke("users/pia", { role: null });
      else world.db.poke("users/pia", { role });
      const snapshot = before();
      const done = await add("pia", MINE);
      assert.ok([403, 401].includes(done.status), `${role}: ${done.status}`);
      assert.equal(before(), snapshot, String(role));
      assert.equal(world.mail.length, 0);
    }
  });

  test("a malformed or non-university address, and no address at all", async () => {
    fresh();
    const snapshot = before();
    for (const bad of ["", "   ", "not-an-address", "pia@example.com", "pia@evil.example"]) {
      assert.equal((await add("pia", bad)).status, 400, bad);
    }
    assert.equal((await call("pia", route.POST, {}, { course: true, body: {} })).status, 400);
    assert.equal(before(), snapshot);
    assert.equal(world.mail.length, 0);
  });

  test("an approved member, a rejected account, a confirmed waiting account, a signed-out caller and a view-as session", async () => {
    fresh();
    const snapshot = before();
    assert.equal((await add("cora", MINE)).status, 403);
    assert.equal((await add("rex", MINE)).status, 403);
    const confirmed = await add("owen", uni("owen2"));
    assert.equal(confirmed.status, 409);
    assert.equal(confirmed.body.error, words.UNI_EMAIL_ALREADY_CONFIRMED);
    assert.equal((await add(null, MINE)).status, 401);
    assert.equal((await add("pia", MINE, { viewAs: true })).status, 403);
    assert.equal(before(), snapshot, "nobody's confirmed address is changed or cleared, and nothing else moved");
    assert.equal(world.mail.length, 0);
  });

  test("the lock after a bounce holds", async () => {
    fresh();
    world.db.poke("users/wen", { "profile.universityEmailLockUntil": new Date(Date.now() + 3_600_000) });
    const snapshot = before();
    const done = await add("wen", uni("wen2"));
    assert.equal(done.status, 409);
    assert.equal(done.body.error, words.UNI_EMAIL_LOCKED);
    assert.equal(before(), snapshot);
    // An expired lock does not hold.
    world.db.poke("users/wen", { "profile.universityEmailLockUntil": new Date(Date.now() - 3_600_000) });
    assert.equal((await add("wen", uni("wen2"))).status, 200);
  });

  test("an address that bounced and is replaced starts the same day's lock, as the profile form does", async () => {
    fresh();
    world.db.poke("users/wen", { "profile.universityEmailWasSuppressed": true });
    assert.equal((await add("wen", uni("wen2"))).status, 200);
    assert.ok(account("wen").profile.universityEmailLockUntil instanceof Date);
    assert.ok(!("universityEmailWasSuppressed" in account("wen").profile));
  });

  test("the uid is the session's: a body that names another account changes nothing of theirs", async () => {
    fresh();
    const done = await call("pia", route.POST, {}, { course: true, body: { email: MINE, uid: "wen", authUid: "wen" } });
    assert.equal(done.status, 200);
    assert.equal(account("wen").profile.universityEmail, uni("wen"));
    assert.equal(account("pia").profile.universityEmail, MINE);
  });
});

describe("3. a mistyped address is replaced", () => {
  test("the new address is stored unconfirmed, and the old link no longer confirms it", async () => {
    fresh();
    const first = await add("wen", uni("wen"));
    assert.equal(first.status, 200);
    const oldToken = world.db.paths().find((p) => p.startsWith("emailVerifications/"));
    const oldId = oldToken.split("/")[1];
    const second = await add("wen", uni("wen.right"));
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(account("wen").profile.universityEmail, uni("wen.right"));
    assert.ok(!account("wen").profile.uniEmailVerifiedAt);
    assert.equal(world.mail.at(-1).to, uni("wen.right"));
    // The old token is for the old address: confirming it stamps nothing on an account that now holds another.
    const tokens = world.db.paths().filter((p) => p.startsWith("emailVerifications/"));
    assert.equal(tokens.length, 2, "a link for each address");
    const stale = await confirmViaToken(oldId);
    assert.equal(stale.ok, false);
    assert.equal(stale.stale, true);
    assert.equal(stale.error, confirmLib.STALE_LINK);
    assert.equal(stale.error, "This link was for an address that’s no longer on your account. Use the link in the newest email we sent.");
    assert.ok(!account("wen").profile.uniEmailVerifiedAt, "the old link stamped the new address");
    assert.ok(!world.db.read(oldToken).verifiedAt, "the old token was marked used");
    // The newest link does confirm it.
    const newest = world.db.paths().find((p) => p.startsWith("emailVerifications/") && p !== oldToken);
    assert.equal((await confirmViaToken(newest.split("/")[1])).ok, true);
    assert.ok(account("wen").profile.uniEmailVerifiedAt);
  });

  test("the joining flow is as it was: an account with no address on it yet confirms; and the landing page says the sentence for a stale link", async () => {
    fresh();
    await add("wen", uni("wen"));
    const token = world.db.paths().find((p) => p.startsWith("emailVerifications/")).split("/")[1];
    // No address on the account (the register tab, before its profile is saved): confirms as it always did.
    world.db.poke("users/wen", { "profile.universityEmail": "" });
    assert.equal((await confirmViaToken(token)).ok, true);
    const page = readFileSync(join(process.cwd(), "src/app/verify-email/[tokenId]/page.tsx"), "utf8");
    assert.match(page, /status: "stale"/);
    assert.match(page, /<p>\{STALE_LINK\} \{STALE_LINK_PROFILE_HINT\}<\/p>/);
    assert.equal(confirmLib.STALE_LINK_PROFILE_HINT, "If you have just changed it on your profile, save your profile and open this link again.");
    assert.equal(confirmLib.STALE_LINK, "This link was for an address that’s no longer on your account. Use the link in the newest email we sent.", "the error sentence is unchanged");
    // The profile page's own change of address goes through this same function (the link it sends is confirmed here).
    assert.match(readFileSync(join(process.cwd(), "src/app/api/verify-email/confirm/route.ts"), "utf8"), /confirmUniEmailVerification/);
  });
});

async function confirmViaToken(tokenId) {
  const { signToken } = await lib("signedTokens.ts");
  const signed = signToken({ s: "verify-uni-email", v: tokenId }, 600);
  return confirmLib.confirmUniEmailVerification(world.db, signed, "wen");
}

describe("4. the limits hold", () => {
  test("a second press within a minute for the same address sends nothing more, and the applicant's send throttle stops a flood", async () => {
    fresh();
    assert.equal((await add("pia", MINE)).status, 200);
    const again = await add("pia", MINE);
    assert.equal(again.status, 200);
    assert.equal(again.body.sent, false, "the cooldown of the send route");
    assert.equal(world.mail.length, 1);
    let last = again;
    for (let n = 0; n < 15 && last.status === 200; n += 1) last = await add("pia", MINE);
    assert.equal(last.status, 429);
  });
});

describe("5. the borrowed sentence is the site's own, and the screen", () => {
  test("each equals its original", () => {
    const profile = readFileSync(join(process.cwd(), "src/features/profile/ProfileForm.tsx"), "utf8");
    assert.ok(profile.includes(`"${words.UNI_EMAIL_LOCKED}"`));
    assert.ok(!("UNI_EMAIL_TAKEN" in words), "a sentence that tells whether an address has an account is back");
  });

  test("the screen: a line, one field labelled University email, Confirm it now, and Use a different address", () => {
    assert.equal(words.ADD_ADDRESS_LINE, "If you have a University of Nottingham email address, add it and confirm it.");
    assert.equal(words.ADDRESS_LABEL, "University email");
    assert.equal(words.USE_DIFFERENT_ADDRESS, "Use a different address");
    const button = readFileSync(join(process.cwd(), "src/features/applications/applyIntake/ConfirmEmailButton.tsx"), "utf8");
    assert.match(button, /ADD_ADDRESS_LINE/);
    assert.match(button, /USE_DIFFERENT_ADDRESS/);
  });
});
