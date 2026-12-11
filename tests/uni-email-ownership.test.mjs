/**
 * Verifying a university email credits the account that PROVES it, never a
 * bystander who clicks a link.
 *
 * WHY. The `emailVerifications` token binds to the uid of the signed-in caller
 * who asked for the link. Uni-email verification is an attribute proof on an
 * already-signed-in account, so the confirmation is bound to the caller's own
 * session: `confirmUniEmailVerification` takes the confirming caller's uid
 * and refuses a token minted for a different account before it flips
 * `verifiedAt` or stamps the user doc. This guard:
 *
 *  1. EXECUTES `confirmUniEmailVerification` against a fake Firestore as the
 *     token's own account (verifies), as a different account (403, no write),
 *     and signed out (401, no write).
 *  2. THE TREE: every write of the trusted `profile.uniEmailVerifiedAt` flag in
 *     `src` is registered with whether it STAMPS (server-side, Admin SDK,
 *     bypassing the rules, so it must bind to a proven owner) or CLEARS it,
 *     both directions. A new stamp site fails here until it is declared.
 *  3. The two call sites of the helper pass the caller's own session uid.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = 1_800_000_000_000;

// ---------------------------------------------------------------------------
// Fake Firestore: collection().doc().get(), a batch with update()/commit(), and a transaction with get()/update().
// ---------------------------------------------------------------------------
function makeDb(store) {
  const data = store;
  const snapOf = (collection, id) => ({
    id,
    exists: Object.prototype.hasOwnProperty.call(data[collection] ?? {}, id),
    data: () => (data[collection] ?? {})[id],
    ref: { __collection: collection, __id: id },
  });
  const write = (ref, patch) => {
    data[ref.__collection] ??= {};
    data[ref.__collection][ref.__id] = { ...(data[ref.__collection][ref.__id] ?? {}), ...patch };
  };
  return {
    data,
    collection: (name) => ({
      doc: (id) => ({
        __collection: name,
        __id: id,
        get: async () => snapOf(name, id),
      }),
    }),
    runTransaction: async (work) => {
      const ops = [];
      const result = await work({
        get: async (ref) => snapOf(ref.__collection, ref.__id),
        update: (ref, patch) => ops.push(() => write(ref, patch)),
      });
      ops.forEach((op) => op());
      return result;
    },
    batch() {
      const ops = [];
      return {
        update: (ref, patch) => ops.push(() => write(ref, patch)),
        commit: async () => ops.forEach((op) => op()),
      };
    },
  };
}

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    [
      "firebase-admin/firestore",
      `export const Timestamp = { now: () => ({ toMillis: () => ${NOW} }) };`,
    ],
    ["@/lib/signedTokens", "export const verifyToken = () => ({ s: 'verify-uni-email', v: 'tok1' });"],
    [
      "@/lib/firestore/uniEmailOwnership",
      "export const findVerifiedUniEmailOwner = async () => { globalThis.__between?.(); return globalThis.__owner ?? null; };",
    ],
  ]),
});

const { confirmUniEmailVerification } = await loadTs("lib/email/confirmUniEmailVerification.ts");

const UNI = "someone@nottingham.ac.uk";
const AUTH_UID = "owner-uid";

function seed() {
  return {
    emailVerifications: {
      tok1: {
        authUid: AUTH_UID,
        email: UNI,
        verifiedAt: null,
        expiresAt: { toMillis: () => NOW + 100_000, toDate: () => new Date(NOW + 100_000) },
      },
    },
    users: {
      [AUTH_UID]: { profile: { universityEmail: UNI } },
    },
  };
}

const tokenVerifiedAt = (db) => db.data.emailVerifications.tok1.verifiedAt;
const userStamp = (db) => db.data.users[AUTH_UID]["profile.uniEmailVerifiedAt"];

describe("confirmUniEmailVerification ownership binding", () => {
  test("the token's own account verifies, flipping the token and stamping the user doc", async (t) => {
    t.mock.method(console, "log", () => {});
    globalThis.__owner = null;
    const db = makeDb(seed());
    const res = await confirmUniEmailVerification(db, "signed", AUTH_UID);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.ok(tokenVerifiedAt(db), "the token's verifiedAt was not set");
    assert.ok(userStamp(db), "the user doc's uniEmailVerifiedAt was not stamped");
  });

  test("a DIFFERENT account is refused (403) and nothing is written", async (t) => {
    t.mock.method(console, "log", () => {});
    globalThis.__owner = null;
    const db = makeDb(seed());
    const res = await confirmUniEmailVerification(db, "signed", "attacker-uid");
    assert.equal(res.ok, false);
    assert.equal(res.status, 403, JSON.stringify(res));
    assert.equal(tokenVerifiedAt(db), null, "a stranger's confirmation flipped the token");
    assert.equal(userStamp(db), undefined, "a stranger's confirmation stamped the owner's account");
  });

  test("a signed-out caller is refused (401) and nothing is written", async (t) => {
    t.mock.method(console, "log", () => {});
    globalThis.__owner = null;
    const db = makeDb(seed());
    const res = await confirmUniEmailVerification(db, "signed", null);
    assert.equal(res.ok, false);
    assert.equal(res.status, 401, JSON.stringify(res));
    assert.equal(tokenVerifiedAt(db), null);
    assert.equal(userStamp(db), undefined);
  });
});

describe("an address swapped in between the check and the stamp is never stamped", () => {
  const OTHER = "replacement@nottingham.ac.uk";

  test("the confirmation: the account changes its address after the early check, so the old link stamps nothing and is not marked used", async (t) => {
    t.mock.method(console, "log", () => {});
    t.mock.method(console, "warn", () => {});
    globalThis.__owner = null;
    const db = makeDb(seed());
    // The lookup between the early stale check and the write is where a replacement lands.
    globalThis.__between = () => {
      db.data.users[AUTH_UID].profile = { universityEmail: OTHER };
    };
    try {
      const res = await confirmUniEmailVerification(db, "signed", AUTH_UID);
      assert.equal(res.ok, false, JSON.stringify(res));
      assert.equal(res.stale, true);
      assert.equal(tokenVerifiedAt(db), null, "the old link was marked used");
      assert.equal(userStamp(db), undefined, "the replacement address was stamped on the old link's proof");
      assert.equal(db.data.users[AUTH_UID].profile.uniEmailVerifiedAt, undefined);
    } finally {
      globalThis.__between = undefined;
    }
  });

  test("the reconcile stamp: the account holds a different address by the time it writes, so nothing is stamped", async () => {
    const stampLoader = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
    const { stampVerifiedUniEmailForUser } = await stampLoader.loadTs("lib/firestore/uniEmailOwnership.ts");
    const verifiedAt = { toMillis: () => NOW };
    const mk = (swapAfterQuery) => {
      const users = { [AUTH_UID]: { profile: { universityEmail: UNI } }, "someone-else": { profile: {} } };
      const writes = [];
      const snapOf = (id) => ({ id, exists: id in users, data: () => users[id] });
      const db = {
        collection: () => ({
          doc: (id) => ({ __id: id, get: async () => snapOf(id) }),
          where: () => ({
            get: async () => {
              if (swapAfterQuery) users[AUTH_UID].profile = { universityEmail: OTHER };
              return { docs: [{ data: () => ({ email: UNI, verifiedAt }) }] };
            },
          }),
          get: async () => ({ docs: Object.entries(users).map(([id, data]) => ({ id, data: () => data })) }),
        }),
        runTransaction: async (work) => work({ get: async (ref) => snapOf(ref.__id), update: (ref, patch) => writes.push([ref.__id, patch]) }),
      };
      return { db, writes };
    };
    const swapped = mk(true);
    assert.deepEqual(await stampVerifiedUniEmailForUser(swapped.db, AUTH_UID), { stamped: false });
    assert.deepEqual(swapped.writes, [], "the replacement address was stamped with the old address's proof");
    const steady = mk(false);
    assert.deepEqual(await stampVerifiedUniEmailForUser(steady.db, AUTH_UID), { stamped: true });
    assert.equal(steady.writes.length, 1);
  });
});

// ---------------------------------------------------------------------------
// The tree: every writer of the trusted uniEmailVerifiedAt flag.
// ---------------------------------------------------------------------------
/**
 * Files that write `profile.uniEmailVerifiedAt` via the dotted field path, and
 * what each does. A STAMP writes a truthy value and, because it uses the Admin
 * SDK (which bypasses firestore.rules), MUST bind the write to a proven owner.
 * A CLEAR removes the flag and is safe anywhere (the rules already permit a
 * self-clear). Both directions.
 */
const STAMP_SITES = {
  "src/lib/email/confirmUniEmailVerification.ts": {
    kind: "stamp",
    reason:
      "The magic-link click path. Binds the stamp to callerUid === token.authUid AND profile.universityEmail === the verified address, so only the account that proved the inbox is credited.",
  },
  "src/lib/firestore/uniEmailOwnership.ts": {
    kind: "stamp",
    reason:
      "stampVerifiedUniEmailForUser, the reconcile path. Binds the stamp to a VERIFIED emailVerifications token for (uid, uniEmail) and re-checks no other account owns the address before writing.",
  },
  "src/lib/applications/applicant/uniEmailChange.ts": {
    kind: "clear",
    reason:
      "A waiting account's own change of its university address, from the server: it only ever CLEARS the stamp (FieldValue.delete()), in the same write that changes the address, and refuses an account whose address is already confirmed, so it can never credit an address nobody proved.",
  },
  "src/features/profile/ProfileForm.tsx": {
    kind: "clear",
    reason:
      "The profile form clears the stamp with deleteField() whenever the member changes their university email; a client write can only clear, never set (firestore.rules).",
  },
};

const LITERAL = /"profile\.uniEmailVerifiedAt"/;

function codeOf(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.tsx?$/.test(entry)) yield full;
  }
}

describe("the tree: every writer of profile.uniEmailVerifiedAt", () => {
  test("every write site is registered, both directions", () => {
    const found = [];
    for (const file of walk(join(REPO_ROOT, "src"))) {
      if (LITERAL.test(codeOf(file))) found.push(relative(REPO_ROOT, file).split("\\").join("/"));
    }
    const unregistered = found.filter((f) => !(f in STAMP_SITES));
    assert.deepEqual(
      unregistered,
      [],
      "These files write the trusted profile.uniEmailVerifiedAt flag. Register each " +
        "as a stamp (bound to a proven owner) or a clear, so that every writer of " +
        "the flag is declared and reviewed.",
    );
    const stale = Object.keys(STAMP_SITES).filter((f) => !found.includes(f));
    assert.deepEqual(stale, [], "These registered write sites no longer write the flag: remove them.");
    for (const [file, { kind, reason }] of Object.entries(STAMP_SITES)) {
      assert.ok(reason.trim().length >= 40, `${file}: the reason is a placeholder.`);
      assert.ok(["stamp", "clear"].includes(kind), `${file}: kind must be stamp or clear.`);
    }
  });

  test("a CLEAR site uses deleteField(), and a STAMP site is server-side", () => {
    for (const [file, { kind }] of Object.entries(STAMP_SITES)) {
      const src = readFileSync(join(REPO_ROOT, file), "utf8");
      if (kind === "clear") {
        assert.match(
          src,
          /deleteField\(\)|FieldValue\.delete\(\)/,
          `${file} is registered as a CLEAR but does not clear with deleteField() or FieldValue.delete().`,
        );
      } else {
        assert.match(
          src,
          /import "server-only"/,
          `${file} is registered as a STAMP but is not server-only; a stamp is an ` +
            "Admin-SDK write that bypasses the rules and must never run client-side.",
        );
      }
    }
  });
});

describe("the two call sites resolve and pass the caller's own uid", () => {
  for (const file of [
    "src/app/api/verify-email/confirm/route.ts",
    "src/app/verify-email/[tokenId]/page.tsx",
  ]) {
    test(`${file} passes a session uid into confirmUniEmailVerification`, () => {
      const src = codeOf(join(REPO_ROOT, file));
      assert.match(src, /getSessionUid\(\)/, `${file} must resolve the caller's session uid.`);
      assert.match(
        src,
        /confirmUniEmailVerification\([^)]*session[^)]*\)/,
        `${file} must pass the caller's uid into confirmUniEmailVerification, or the ` +
          "ownership binding is bypassed at this call site.",
      );
    });
  }
});
