/**
 * The whole chain on one page: a seeded member signs in through the site's
 * own login form against the Auth emulator, and the member area opens.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { PEOPLE, openSiteBrowser, recorderFor, signInAs, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();

test("smoke: a seeded member signs in and the member area opens", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("smoke", t, page);
  try {
    await recorder.step(STEPS.smoke[0], async () => {
      await signInAs(page, PEOPLE.bea);
      await page.goto(`${origin}/profile`, { waitUntil: "domcontentloaded" });
      await page.getByText(PEOPLE.bea.email, { exact: false }).first().waitFor({ timeout: 30_000 }).catch(() => {});
      assert.ok(!new URL(page.url()).pathname.startsWith("/login"), `still on ${page.url()}`);
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
