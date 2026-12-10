/**
 * THE APPROVALS STEP, on the emulators: an admin approves waiting accounts one
 * after another on the Approvals page ("Join requests"), through the SAME
 * helper the older browser suite uses (`approvePendingApplicant`), unchanged.
 *
 * Why it exists. The older suite runs against a shared database with other
 * jobs writing to it, and now and then one approval's card is still on the
 * queue 30 seconds after Approve. This spec is the same step with nothing else
 * writing: if the card ever stays here, the cause is in the page, the helper or
 * the emulator, and the failure says which, because it keeps what the stored
 * account said at that moment and the last answers the page had from the
 * database.
 *
 * Two steps:
 *  1. The older journeys' shape: one admin, one browser session, several
 *     accounts approved one after another, with a fresh load of /admin between
 *     them (the helper does that itself). After each, the card is gone AND the
 *     stored account is a member with who and when, and nobody else was
 *     approved on the way.
 *  2. What a shared database adds that one browser does not: a second admin
 *     session already has the queue open when the first approves somebody; after
 *     its own Refresh the card is gone there too and the other waiting account
 *     is still there.
 *
 * The accounts are this spec's own (`approvalsPeople.mjs`), made waiting
 * again by the runner right before the spec runs, so nobody else's waiting
 * account is touched and no other spec sees these.
 *
 * NO WAIT IS LONGER AND NOTHING IS RETRIED to make a step pass: a card that
 * stays is the finding. On a failure the step keeps, beside the page's own
 * screenshot and text, a file with the helper's message, the stored role of
 * every account of the step, and the last answers the page had from the
 * Firestore emulator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIRESTORE_EMULATOR_HOST } from "../../scripts/e2e/emulators/config.mjs";
import { JOURNEY, SECOND_SESSION } from "../../scripts/e2e/emulators/approvalsPeople.mjs";
import { PEOPLE } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { approvePendingApplicant, newSitePage, openSiteBrowser, recorderFor, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin, artifactsDir } = target();
const WAIT = 30_000;
const FIVE_MINUTES = 5 * 60 * 1000;

const roleOf = async (who) => {
  const data = (await seedDb().doc(`users/${who.uid}`).get()).data();
  return { role: data?.role ?? "(no document)", approvedBy: data?.approvedBy ?? null, approvedAt: data?.approvedAt?.toDate?.() ?? null };
};

/** The queue's card for one account, on a page. Found by the address, as the helper does. */
const cardFor = (page, who) => page.getByTestId("approval-card").filter({ hasText: who.email }).first();

/**
 * Press to card gone, in milliseconds, from inside the page: the click on an
 * Approve button and the removal of an approval card, stamped on one clock.
 * Read after the helper returns; reading it changes nothing the helper does.
 */
async function armTimingProbe(page) {
  await page.addInitScript(() => {
    const log = { pressed: [], left: [] };
    window.__approvalsTiming = log;
    document.addEventListener(
      "click",
      (event) => {
        if (event.target instanceof Element && event.target.closest('[data-testid="approval-approve"]')) log.pressed.push(performance.now());
      },
      true,
    );
    const start = () => {
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (node instanceof Element && (node.matches('[data-testid="approval-card"]') || node.querySelector('[data-testid="approval-card"]'))) log.left.push(performance.now());
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start);
  });
}

const readTiming = (page) => page.evaluate(() => window.__approvalsTiming ?? null);

/** The answers the page had from the Firestore emulator: method, path (no ids in it) and status, newest last. */
function recordDatabaseAnswers(page) {
  const seen = [];
  const onResponse = (response) => {
    let url;
    try {
      url = new URL(response.url());
    } catch {
      return;
    }
    if (url.host !== FIRESTORE_EMULATOR_HOST) return;
    seen.push({ at: new Date().toISOString(), method: response.request().method(), path: url.pathname, status: response.status() });
    if (seen.length > 40) seen.shift();
  };
  const onFailed = (request) => {
    let url;
    try {
      url = new URL(request.url());
    } catch {
      return;
    }
    if (url.host !== FIRESTORE_EMULATOR_HOST) return;
    seen.push({ at: new Date().toISOString(), method: request.method(), path: url.pathname, status: `failed: ${request.failure()?.errorText ?? ""}` });
    if (seen.length > 40) seen.shift();
  };
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  return {
    last: () => seen.at(-1) ?? null,
    all: () => [...seen],
    stop: () => {
      page.off("response", onResponse);
      page.off("requestfailed", onFailed);
    },
  };
}

/**
 * Runs one step's work, and when it throws, writes what is needed to say why:
 * the message as it came (the helper's own, which names the card and the
 * queue), every account's stored role at that moment, and the page's last
 * answers from the database. Then throws the same error: no retry.
 */
async function keepOnFailure(label, accounts, sessions, work) {
  try {
    return await work();
  } catch (err) {
    try {
      const roles = {};
      for (const who of accounts) roles[who.uid] = await roleOf(who);
      const dir = join(artifactsDir, "approvals");
      mkdirSync(dir, { recursive: true });
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      writeFileSync(
        join(dir, `${slug}.why.json`),
        `${JSON.stringify({ message: String(err?.message ?? err), storedRoles: roles, databaseAnswers: Object.fromEntries(Object.entries(sessions).map(([name, answers]) => [name, { last: answers.last(), recent: answers.all() }])) }, null, 2)}\n`,
        "utf8",
      );
    } catch (writeErr) {
      console.error(`[approvals] could not keep the diagnosis: ${writeErr.message}`);
    }
    throw err;
  }
}

test("approvals: several accounts one after another, and a second session that sees them go", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("approvals", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  const admin = PEOPLE.admin;
  const started = Date.now();
  try {
    await signInAs(page, admin);

    await step(STEPS.approvals[0], async () => {
      for (const who of [...JOURNEY, SECOND_SESSION.approved, SECOND_SESSION.left]) {
        assert.equal((await roleOf(who)).role, "pending", `${who.uid} is not waiting at the start: the runner puts these accounts back before the spec`);
      }
      await armTimingProbe(page);
      const answers = recordDatabaseAnswers(page);
      const taken = [];
      try {
        await keepOnFailure("journey", JOURNEY, { admin: answers }, async () => {
          for (const [index, who] of JOURNEY.entries()) {
            await approvePendingApplicant(page, origin, { email: who.email });
            const timing = await readTiming(page);
            assert.ok(timing && timing.pressed.length >= 1 && timing.left.length >= 1, `no press-to-leave timing was read for approval ${index + 1}`);
            taken.push(Math.round(timing.left.at(-1) - timing.pressed.at(-1)));

            const stored = await roleOf(who);
            assert.equal(stored.role, "member", `approval ${index + 1}: the card left, but the stored account says ${stored.role}`);
            assert.equal(stored.approvedBy, admin.uid, `approval ${index + 1}: the approval does not say who approved`);
            assert.ok(stored.approvedAt && Math.abs(stored.approvedAt.getTime() - Date.now()) < FIVE_MINUTES && stored.approvedAt.getTime() >= started - 1000, `approval ${index + 1}: the approval does not say when`);
            for (const later of JOURNEY.slice(index + 1)) {
              assert.equal((await roleOf(later)).role, "pending", `approval ${index + 1} approved somebody else as well`);
            }
          }
        });
      } finally {
        answers.stop();
        // Said in the run's output, so a run of many can name its slowest approval.
        process.stdout.write(`[approvals] press to card gone, ms: ${taken.join(", ")}\n`);
      }
    });

    await step(STEPS.approvals[1], async () => {
      const { approved, left } = SECOND_SESSION;
      const second = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(second.page, origin);
        await signInAs(second.page, admin);
        await second.page.goto(`${origin}/admin`, { waitUntil: "domcontentloaded" });
        await cardFor(second.page, approved).waitFor({ timeout: WAIT });
        await cardFor(second.page, left).waitFor({ timeout: WAIT });

        const answers = { first: recordDatabaseAnswers(page), second: recordDatabaseAnswers(second.page) };
        try {
          await keepOnFailure("second-session", [approved, left], answers, async () => {
            await approvePendingApplicant(page, origin, { email: approved.email });
            assert.equal((await roleOf(approved)).role, "member", "the card left the first session, but the stored account is not a member");
            // The second session's own refresh: one press, one wait, no retry.
            await second.page.getByRole("button", { name: "Refresh", exact: true }).click();
            await cardFor(second.page, approved).waitFor({ state: "detached", timeout: WAIT });
            await cardFor(second.page, left).waitFor({ timeout: WAIT });
            assert.equal((await roleOf(left)).role, "pending", "the other waiting account was approved as well");
          });
        } finally {
          answers.first.stop();
          answers.second.stop();
        }
      } finally {
        await second.context.close();
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
