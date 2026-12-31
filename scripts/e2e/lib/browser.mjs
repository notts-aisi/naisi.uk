/**
 * Helpers for the BROWSER-driven specs under tests/e2e (the Playwright ones),
 * shared so every spec relaxes the same thing in the same way, and only on a
 * server this harness started itself.
 *
 * ## The reCAPTCHA stub, and why it is a stub rather than a test key
 *
 * `scripts/e2e/run.mjs` hands the local server Google's always-pass reCAPTCHA
 * SECRET, so `siteverify` accepts any token string. The fetch-based batteries
 * simply post a junk token. A browser cannot: the client widget
 * (`RecaptchaInvisible`) obtains its token from Google's `api.js`, and once a
 * secret is set the server treats a missing token as a refusal. Google's
 * published test SITE key does not help, because it is a v2 Checkbox key and
 * the widget renders as Invisible, which fails with "Invalid key type" and
 * yields nothing (the component's own comment says as much). The applicant
 * funnel's first two real runs both stopped there, at "We could not confirm
 * you are a person".
 *
 * So the relaxation is moved to where the fetch batteries already have it:
 * this helper intercepts the `api.js` request in Playwright and serves a
 * fifteen-line `grecaptcha` that calls back a fixed token, which the
 * always-pass secret then accepts. Nothing here touches product code, and
 * nothing here is reachable outside a Playwright page.
 *
 * ## It only arms on loopback
 *
 * Against a deployed target the server holds a REAL secret, a stubbed
 * token would be refused, and more importantly the point of dev mode is to
 * prove the real widget and the real secret agree. The helper therefore
 * checks the target origin and does nothing unless it is loopback, the same
 * test `lib/env.mjs` applies to the per-run token secret.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isLoopbackOrigin, loadSecrets } from "./env.mjs";
import { pathForLog } from "./pathForLog.mjs";
import { assertTracingAllowed, pauseTracingFor, saveTrace, startTracing } from "./trace.mjs";

export { pauseTracingFor };

/** Every locator in these helpers waits at most this long. Generous: a
 *  deployed backend may be starting cold. */
const WAIT_MS = 30_000;

/**
 * How long the sign-in HANDOFF gets, which is longer than a locator's patience
 * because it is four things rather than one: Firebase mints an id token,
 * /api/auth/session turns it into a cookie, the app pushes at a route, and a
 * dev server may still be compiling that route while other specs keep it busy.
 */
const SIGN_IN_HANDOFF_MS = 120_000;

/** How long a fill is given to survive before it is read back. */
const FILL_SETTLE_MS = 500;
/**
 * Where `(app)/layout.tsx` parks a signed-in account whose stored policy
 * version is behind the current one, on production builds only.
 */
const RE_CONSENT_PATH = "/re-consent";

/**
 * The viewport every browser spec gets unless it says otherwise.
 *
 * A desktop size on purpose: the admissions availability grid renders one day
 * at a time below 48rem and all seven columns above it, and the funnel drags
 * down a column that only exists in the wide layout. Specs that want the
 * mobile layout ask for it explicitly, so the default never drifts.
 */
export const DEFAULT_VIEWPORT = { width: 1280, height: 900 };

/** A phone's viewport, for a step that asks a page for its narrow layout. */
export const PHONE_VIEWPORT = { width: 390, height: 844 };

/**
 * WHAT A CARD CUTS OFF. Every link, button and paragraph inside `card` whose
 * box runs past the card's left or right edge, as the first words of each
 * with how far over it is, or an empty list when everything sits inside.
 *
 * For a layout that only goes wrong at one width: a row that turns into a
 * column on a phone can push a child into a second column beside the first,
 * where the card's own clipping hides it and the page's width never grows,
 * so neither a desktop step nor a check for sideways scrolling sees it. It
 * only ASSERTS: a spec compares the answer with an empty list, and nothing
 * acts on a measurement.
 *
 * @param {import('playwright').Locator} card
 * @returns {Promise<string[]>}
 */
export async function cutOffBy(card) {
  return card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const out = [];
    for (const child of element.querySelectorAll("a, button, p")) {
      const inner = child.getBoundingClientRect();
      if (inner.width === 0 || inner.height === 0) continue;
      const over = Math.max(inner.right - box.right, box.left - inner.left);
      if (over > 1) out.push(`${JSON.stringify((child.textContent ?? "").trim().slice(0, 60))} by ${Math.round(over)}px`);
    }
    return out;
  });
}

/** The URL the widget loads. Pinned to what `RecaptchaInvisible` appends. */
export const RECAPTCHA_SCRIPT_URL = "https://www.google.com/recaptcha/api.js";

/** What the stub hands back on loopback. Any string passes under the always-pass secret. */
export const LOOPBACK_RECAPTCHA_TOKEN = "e2e-loopback-recaptcha-token";

/**
 * What the stub hands the widget in bypass mode. It never reaches the server:
 * the stub blanks it in the request body on its way out. See `armRecaptcha`.
 */
export const BYPASS_PLACEHOLDER_TOKEN = "e2e-bypass-placeholder-token";

/**
 * The header the reCAPTCHA gate's harness bypass reads. Pinned to
 * `RECAPTCHA_BYPASS_HEADER` in src/lib/recaptcha/bypass.ts; the guard in
 * tests/funnel-harness-guards.test.mjs compares the two.
 */
export const RECAPTCHA_BYPASS_HEADER = "x-e2e-recaptcha-bypass";

/**
 * The class the REAL invisible widget gives the element it injects into its
 * container. The stub injects one too, so a spec can wait for "the widget is
 * mounted and can be asked" with one locator in both modes.
 */
export const RECAPTCHA_BADGE_SELECTOR = ".grecaptcha-badge";

/**
 * The stand-in `api.js`. Mirrors exactly the surface `RecaptchaInvisible`
 * uses: `render` returns a widget id, remembers the callback and injects the
 * badge element the real widget would; `execute` calls back asynchronously
 * (the real widget is async, and the component sets its pending resolver
 * before calling execute); `reset` is a no-op.
 *
 * With `blankOnTheWire`, the token is a placeholder the FORM sees and the
 * SERVER never does: `fetch` is wrapped so that a JSON body carrying it goes
 * out with an empty string in its place. Exported for the guard in
 * tests/funnel-harness-guards.test.mjs, which runs the stub.
 */
export function recaptchaStub(token, { blankOnTheWire = false } = {}) {
  const blanking = blankOnTheWire
    ? `
  const needle = ${JSON.stringify(JSON.stringify(token))};
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (init && typeof init.body === "string" && init.body.includes(needle)) {
      init = { ...init, body: init.body.split(needle).join('""') };
    }
    return realFetch(input, init);
  };`
    : "";
  return `
(() => {
  const widgets = [];${blanking}
  window.grecaptcha = {
    render(container, params) {
      widgets.push(params);
      if (container && typeof document !== "undefined") {
        const badge = document.createElement("div");
        badge.className = "grecaptcha-badge";
        badge.dataset.e2eStub = "true";
        container.appendChild(badge);
      }
      return widgets.length - 1;
    },
    execute(id) {
      const widget = widgets[id ?? 0];
      if (widget && typeof widget.callback === "function") {
        setTimeout(() => widget.callback(${JSON.stringify(token)}), 0);
      }
    },
    reset() {},
  };
})();
`;
}

/**
 * Arms whatever lets this page through the reCAPTCHA gate on this target, and
 * says which. Returns one of:
 *
 *  - "stubbed": the target is loopback. The stub above is served in place of
 *    Google's script and hands back a fixed token, which the always-pass
 *    secret the local server runs with accepts. Nothing else is needed.
 *  - "bypass": the target is deployed and `.env.e2e.secrets.local` (or the
 *    environment) carries E2E_RECAPTCHA_BYPASS_SECRET. Every request from
 *    this page's context carries the bypass header, and the request that
 *    reaches the gate is tokenless: the gate consults the bypass only for a
 *    tokenless request (src/lib/recaptcha/bypass.ts).
 *
 *    Tokenless ON THE WIRE, not in the form. The RSVP form refuses to post
 *    without a token, because a press before Google's script has loaded
 *    should say "wait a moment" rather than spend a request, so an empty
 *    token handed to it would never leave the browser. The stub therefore
 *    hands the form a placeholder, which satisfies any such guard, and blanks
 *    it in the request body, which keeps the request tokenless for the gate.
 *  - false: the target is deployed and there is no secret. The real widget
 *    runs, which challenges headless Chromium with images, so the spec skips
 *    its reCAPTCHA-dependent steps and the runner reports them.
 *
 * Truthy in the two armed cases, which is what every spec branches on. The
 * old name is kept as an alias so the eight specs read the same.
 */
export async function armRecaptcha(page, origin) {
  if (isLoopbackOrigin(origin)) {
    await page.route(`${RECAPTCHA_SCRIPT_URL}**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: recaptchaStub(LOOPBACK_RECAPTCHA_TOKEN),
      }),
    );
    return "stubbed";
  }
  const { recaptchaBypassSecret } = loadSecrets();
  if (!recaptchaBypassSecret) return false;
  await page.context().setExtraHTTPHeaders({ [RECAPTCHA_BYPASS_HEADER]: recaptchaBypassSecret });
  await page.route(`${RECAPTCHA_SCRIPT_URL}**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: recaptchaStub(BYPASS_PLACEHOLDER_TOKEN, { blankOnTheWire: true }),
    }),
  );
  return "bypass";
}

/** The name the specs use; see armRecaptcha. */
export const stubRecaptchaOnLoopback = armRecaptcha;

/**
 * Waits until a reCAPTCHA widget is mounted on the page, stub or real.
 *
 * `RecaptchaInvisible` loads Google's script in an effect and only then
 * renders the widget; until it has, `execute()` resolves null and the route
 * refuses the request. A person takes seconds to read the page and press the
 * button. A spec presses it in milliseconds, and the third real run of the
 * funnel lost to exactly that race. So a spec waits for the badge before it
 * presses anything reCAPTCHA-gated. `attached` rather than `visible`: the real
 * badge can sit off-screen, and being in the DOM is what says render() ran.
 */
export async function waitForRecaptchaWidget(page, { timeout = 30_000 } = {}) {
  await page
    .locator(RECAPTCHA_BADGE_SELECTOR)
    .first()
    .waitFor({ state: "attached", timeout })
    .catch((err) => {
      throw new Error(
        `no reCAPTCHA widget mounted within ${timeout}ms (${RECAPTCHA_BADGE_SELECTOR} never ` +
          "appeared). In local mode that means the stub script was not served; against " +
          `a deployed target it means Google's api.js did not load. ${err.message}`,
      );
    });
}

/**
 * Waits until React has actually hydrated the element `selector` matches.
 *
 * Every page this harness drives is server-rendered, so its markup is on
 * screen and its controls are in the DOM long before anything is listening to
 * them. A gesture in that window does not fail loudly: a press runs the
 * browser's own default form submission, and a pointer drag over a grid does
 * nothing whatsoever. Both were seen on a shared dev server, and a dev server
 * is where this bites, because it compiles a route on first request while the
 * bundle is still on its way.
 *
 * The probe is React's own bookkeeping: `precacheFiberNode` puts a
 * `__reactFiber$<key>` property on every host node it hydrates, and server
 * markup carries none. A React internal on purpose, because every public
 * signal (a load event, a network idle) answers a different question than "is
 * this control live yet", and a fixed sleep is a guess. If React ever renames
 * it, this times out saying the node never hydrated, which points at this
 * comment rather than at the product.
 *
 * `tests/e2e/events-rsvp.spec.mjs` carries its own testId-shaped copy of this,
 * written before there was a shared one. Fold it in the next time that spec is
 * run.
 */
export async function waitForHydration(page, selector, { timeout = WAIT_MS } = {}) {
  await page
    .waitForFunction(
      (css) => {
        const el = document.querySelector(css);
        return Boolean(el) && Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
      },
      selector,
      { timeout, polling: 100 },
    )
    .catch((err) => {
      throw new Error(
        `${selector} was still un-hydrated ${timeout}ms after the page loaded, so a ` +
          "press or a drag on it would reach the browser's default behaviour rather " +
          `than the app's. ${err.message}`,
      );
    });
}

// ---------------------------------------------------------------------------
// Opening a browser
// ---------------------------------------------------------------------------

/**
 * Chromium, one context, one page. Shared so every spec opens the same
 * browser the same way.
 *
 * Playwright is imported dynamically because it is NOT a dependency of this
 * repo: the root package.json is what App Hosting runs `npm ci` against on the
 * critical path of every production deploy, and a browser automation library
 * plus a downloaded Chromium has no business there. A static import here would
 * break `npm test`, which imports this module through the spec files.
 */
/**
 * Every context asks for reduced motion, and that is a correctness decision
 * rather than a speed one. The app honours `prefers-reduced-motion` in over a
 * hundred stylesheets, so with it set the page reaches its final layout and
 * STAYS there. Without it a spec races whatever is still moving: the
 * availability drag failed three different ways on the Linux runner (no
 * pointerdown at all, every move ignored, and a run that painted two cells of
 * eight), and the trace showed the pointer landing on a
 * `<span>` a single round trip after the grid had been verified under it. The
 * admissions path animates its sticky save bar, which is exactly the element
 * those comments kept blaming.
 *
 * It also matches how a real person with that preference uses the site, so it
 * is a configuration worth covering rather than a thumb on the scale.
 */
const CONTEXT_OPTIONS = { reducedMotion: "reduce" };
/**
 * A context records a Playwright trace ONLY when `E2E_TRACE=1` is in the
 * environment, on a person's own machine (see ./trace.mjs for why, and for the
 * CI refusal). A trace holds what was typed, the session and a snapshot of
 * every screen, so with it off nothing is recorded and no `*.trace.zip` is
 * written; a failed step still keeps its screenshot and page text.
 *
 * With it on, it is the diagnostic the availability-grid drag never had: a DOM
 * snapshot before and after each action, a screencast, the console and the
 * network, so "what was under the pointer" is answered from one failing run.
 * Nothing is written unless a step fails, when the recorder saves it beside
 * the screenshot (see `createStepRecorder`).
 */
const TRACE_OPTIONS = { screenshots: true, snapshots: true };
export async function openBrowser({ viewport = DEFAULT_VIEWPORT } = {}) {
  // Before a browser opens: a run that holds a real sign-in does not trace in CI.
  assertTracingAllowed(process.env, loadSecrets());
  const playwright = await import("playwright");
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ viewport, ...CONTEXT_OPTIONS });
  await startTracing(context, TRACE_OPTIONS);
  const page = await context.newPage();
  return { browser, context, page };
}

/**
 * A second identity in the same browser: a fresh context, so its cookies and
 * its Firebase Auth client state are its own.
 *
 * This is how a spec signs in as an admin and as a member at the same time
 * without signing either out. Signing out and back in would work but proves
 * something weaker, because the interesting assertions are about one identity
 * seeing what the other just did.
 */
export async function newIdentityPage(browser, { viewport = DEFAULT_VIEWPORT } = {}) {
  const context = await browser.newContext({ viewport, ...CONTEXT_OPTIONS });
  await startTracing(context, TRACE_OPTIONS);
  const page = await context.newPage();
  return { context, page };
}

// ---------------------------------------------------------------------------
// Named steps, and the completion marker that proves they ran
// ---------------------------------------------------------------------------

/**
 * The step recorder every browser spec runs its work through.
 *
 * Three jobs, all of which were learned the hard way on the applicant funnel
 * and none of which any spec should reimplement:
 *
 * 1. IT RECORDS WHAT RAN. Every way a spec can decline to run (no Playwright,
 *    no fixture, a skip) still exits `node --test` at 0, which is
 *    indistinguishable from a pass. So each step records its name as it
 *    finishes and `writeMarker()` writes the list; `scripts/run-e2e.mjs`
 *    deletes the marker before the run and refuses to report success unless it
 *    comes back naming every step in `SPEC.steps`.
 * 2. IT RECORDS WHAT DID NOT. A step this mode cannot run is skipped through
 *    node:test, so the output says so, and recorded under `skipped` with its
 *    reason, never under `steps`. The runner accepts exactly the reCAPTCHA
 *    set against a deployed target and nothing else.
 * 3. IT KEEPS THE PAGE. A selector timeout says what the spec wanted and
 *    nothing about what the page showed instead. On the funnel's first real
 *    run that difference was an afternoon: the apply form never appeared, and
 *    the reason (the route had refused the reCAPTCHA token) was only in the
 *    server log. So a step that throws leaves a screenshot, the page's text
 *    and, only when `E2E_TRACE=1` on a person's own machine, the context's
 *    trace under `artifactsDir`, named after the step, before the failure is
 *    reported. Open the trace with
 *    `npx playwright show-trace <file>.trace.zip`: it holds a DOM snapshot
 *    before and after every action, so "what was under the pointer" and "what
 *    had the page done since the last step" are read off it rather than
 *    reproduced. Best effort: a browser that has already gone must not turn
 *    one failure into two.
 */
export function createStepRecorder({ t, page, markerPath, artifactsDir, skipReasonFor }) {
  const completed = [];
  const skipped = [];
  const reasonFor = typeof skipReasonFor === "function" ? skipReasonFor : () => null;

  async function captureFailure(name) {
    try {
      mkdirSync(artifactsDir, { recursive: true });
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const png = join(artifactsDir, `${slug}.png`);
      const txt = join(artifactsDir, `${slug}.txt`);
      await page.screenshot({ path: png, fullPage: true });
      const body = await page.locator("body").innerText().catch(() => "");
      // Where the page was as a path, its secrets left out (`pathForLog`): the file may be uploaded with the run.
      writeFileSync(txt, `${pathForLog(page.url())}\n\n${body}\n`, "utf8");
      // The trace of THIS page's context, when one was asked for (E2E_TRACE=1):
      // with tracing off nothing was recorded and nothing is written. A spec
      // with a second identity has a second context whose trace is discarded
      // with the browser; the failing step's page is the one the recorder was given.
      const trace = join(artifactsDir, `${slug}.trace.zip`);
      const traced = await saveTrace(page.context(), trace).catch((err) => {
        console.error(`[e2e-spec] could not save the trace: ${err.message}`);
        return false;
      });
      console.error(
        `[e2e-spec] step failed: "${name}". Page kept at ${png} and ${txt}` +
          `${traced ? `; trace at ${trace} (npx playwright show-trace)` : ""}.`,
      );
    } catch (err) {
      console.error(`[e2e-spec] could not capture the failed page: ${err.message}`);
    }
  }

  return {
    /**
     * Runs one named step and records it only if it finished without throwing.
     */
    async step(name, fn) {
      const skip = reasonFor(name);
      if (skip) {
        await t.test(name, { skip }, () => {});
        skipped.push({ name, reason: skip });
        return;
      }
      let ok = false;
      await t.test(name, async (st) => {
        try {
          await fn(st);
        } catch (err) {
          await captureFailure(name);
          throw err;
        }
        ok = true;
      });
      if (ok) completed.push(name);
    },

    /**
     * Writes the marker. Call it in a `finally`, not after the last step, so a
     * failed run still says which step it got to.
     */
    writeMarker() {
      try {
        mkdirSync(dirname(markerPath), { recursive: true });
        writeFileSync(
          markerPath,
          `${JSON.stringify(
            { finishedAt: new Date().toISOString(), steps: completed, skipped },
            null,
            2,
          )}\n`,
          "utf8",
        );
      } catch (err) {
        console.error(`[e2e-spec] could not write the completion marker: ${err.message}`);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Signing in, and the one admin action several specs need
// ---------------------------------------------------------------------------

/**
 * Signs in through the REAL /login form and waits for the app to take the
 * browser off it.
 *
 * Not a minted session cookie, which the auth harness can produce without a
 * browser and which is enough for a server component. It is NOT enough here:
 * the session picker, the drop-out card and every other client island read
 * `useAuth()`, so a cookie alone leaves them in their signed-out branch and a
 * spec would be testing nothing. Driving the form leaves the browser with real
 * Firebase Auth client state AND the cookie the server wants.
 *
 * ## Why it waits, now that the form no longer loses the race itself
 *
 * An earlier version filled the two boxes and pressed as soon as `#auth-email`
 * was in the DOM. That is right against a deployed build and lost two
 * different races against a dev server, both of which took whole spec runs
 * down with them. Five specs each wrote their own copy of the wait below
 * before it was moved here; this is that fix, once.
 *
 *  1. HYDRATION, which the product now answers rather than this helper. The
 *     two boxes are UNCONTROLLED (AuthEntry reads them out of the DOM when it
 *     needs them), so what is typed before React's first client render
 *     survives it; and the Sign in button carries `disabled` in the server
 *     markup until the form is live, so neither a press nor an Enter in a
 *     field can reach the browser's own submission. Both were the other way
 *     round until the hydration defects this suite found were fixed: the fill
 *     was wiped by React's first render, and a press reloaded /login with two
 *     blank fields and NO message on the form. So the fill goes in FIRST, on
 *     purpose, and the wait is for the button to lose `disabled`, which is the
 *     product's own public statement that the form is listening.
 *  2. THE ENTRANCE. AuthEntry parks the card at `translateX(112vw)` and slides
 *     it in when it clears `entering` (Google Identity Services reporting
 *     ready, or a 3.2 second fallback). A press while the card is still
 *     flying in does nothing at all: no request to identitytoolkit, no error,
 *     no navigation.
 *  3. THE READ-BACK, which is now an assertion instead of a retry loop. The
 *     two fields still holding what they were given, after the form has gone
 *     live, is the fact the other two waits are proxies for. It used to be
 *     refilled up to ten times because a controlled box could wipe it at any
 *     moment; a box that needs that today is a regression of the fix above,
 *     and this says so in one sentence rather than papering over it.
 *
 * Waiting on "the URL stopped being /login" rather than on a destination: a
 * role-pending account lands on /pending-approval and a member on the `next`
 * parameter, and which landing page a role gets is a decision no spec here has
 * a stake in. The handoff gets its own, more generous patience: it is four
 * things rather than one (Firebase mints an id token, /api/auth/session turns
 * it into a cookie, the app pushes at a route, and a dev server may still be
 * compiling that route while other specs keep it busy).
 *
 * The password is never logged, and never compared by value: the read-back
 * compares its LENGTH, so no failure message can carry it.
 *
 * ## The consent page, when the sign-in lands on it
 *
 * On a production build `(app)/layout.tsx` sends any account whose stored
 * `policyVersion` needs the accept page (`needsPolicyAcceptance`: none, or an
 * agreement older than privacy v15 or the current terms) to `/re-consent`
 * before it renders a single authed page, so for such an account the handoff
 * above ends on the consent page rather than in the member area. That is the
 * product working, and the helper treats it the way a person does: it presses
 * the real Accept button, through `acceptReConsentIfAsked`, and waits for the
 * page's own navigation home. The account is then current in the same way a
 * member's is, by its own acceptance recorded through `/api/account/reconsent`,
 * which is why no fixture or spec ever stamps `policyVersion` with the Admin
 * SDK to get past the gate. The gate is off under `next dev`, so against a dev
 * server this branch is simply not taken.
 *
 * Returns `{ reconsented }`, true when the consent page was shown and accepted
 * on this sign-in, so a spec can assert that a stale account was asked exactly
 * once.
 *
 * @param {object} page              Playwright page.
 * @param {string} origin            The target origin.
 * @param {{email: string, password: string}} credentials
 * @param {{timeout?: number, handoffTimeout?: number}} [options]
 *   `timeout` is the patience for the first load and for every locator here.
 *   Pass a longer one on a DEV server, whose first request to a route compiles
 *   it. `handoffTimeout` is the patience for the URL leaving /login, and for
 *   the consent page's navigation home when it was shown.
 * @returns {Promise<{reconsented: boolean}>}
 */
export async function signInWithPassword(
  page,
  origin,
  { email, password },
  { timeout = WAIT_MS, handoffTimeout = SIGN_IN_HANDOFF_MS } = {},
) {
  await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded", timeout });
  const emailBox = page.locator("#auth-email");
  const passwordBox = page.locator("#auth-password");
  const submit = page.locator('button[type="submit"][form="auth-form"]');
  await emailBox.waitFor({ timeout });
  await submit.waitFor({ timeout });

  // From the first key typed to the URL leaving /login, the trace (when one is
  // recording) is closed: it would hold the password as typed. See ./trace.mjs.
  await pauseTracingFor(page.context(), async () => {
    // 1. Fill first, deliberately racing hydration: the boxes are uncontrolled,
    //    so whether this lands before or after React arrives, the values stay.
    await emailBox.fill(email);
    await passwordBox.fill(password);

    // 2. The form is live once its submit button drops `disabled`, which is the
    //    one thing on this page that says so out loud.
    const liveDeadline = Date.now() + timeout;
    for (;;) {
      if (await submit.isEnabled()) break;
      if (Date.now() >= liveDeadline) {
        throw new Error(
          `the Sign in button on ${origin}/login still carried \`disabled\` after ${timeout}ms. ` +
            "AuthEntry disables it until React has hydrated the form, so the page never " +
            "became live and nothing could have been pressed on it anyway.",
        );
      }
      await page.waitForTimeout(100);
    }

    // 3. The card has landed, stated as cheaply as it can be observed: the
    //    submit button is fully inside the viewport rather than off to the right.
    const entranceDeadline = Date.now() + timeout;
    for (;;) {
      const width = page.viewportSize()?.width ?? 0;
      const box = await submit.boundingBox();
      if (box && width > 0 && box.x >= 0 && box.x + box.width <= width) break;
      if (Date.now() >= entranceDeadline) {
        throw new Error(
          `the sign-in card on ${origin}/login had not finished arriving after ${timeout}ms ` +
            "(the Sign in button was still outside the viewport). AuthEntry parks the card " +
            "off screen and slides it in when it clears `entering`; a press before it lands " +
            "does nothing at all, so this refuses rather than pressing into the void.",
        );
      }
      await page.waitForTimeout(100);
    }

    // 4. The read-back. One settle, one look: a live form keeps what it was
    //    given, and a form that does not is a defect rather than a retry.
    await page.waitForTimeout(FILL_SETTLE_MS);
    const keptEmail = (await emailBox.inputValue()) === email;
    const keptPassword = (await passwordBox.inputValue()).length === password.length;
    if (!keptEmail || !keptPassword) {
      throw new Error(
        `the login form on ${origin}/login did not keep the credentials it was given ` +
          `(email kept: ${keptEmail}, password kept: ${keptPassword}). Its boxes are ` +
          "meant to be uncontrolled and read from the DOM at submit; a render that empties " +
          "them is the hydration defect fixed in AuthEntry coming back, and a press now " +
          "would submit two empty fields. The password is compared by length only and is " +
          "not printed.",
      );
    }

    await submit.click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
      timeout: handoffTimeout,
      waitUntil: "domcontentloaded",
    });
  });

  const reconsented = await acceptReConsentIfAsked(page, { timeout, handoffTimeout });
  if (reconsented) {
    console.log(
      "[e2e-browser] the sign-in landed on /re-consent (the stored agreement needed the " +
        "accept page) and the updated policy was accepted through the page.",
    );
  }
  return { reconsented };
}

/**
 * Accepts the updated policy through the REAL consent page, if that is where
 * the browser is standing, and waits for the page to take the browser home.
 *
 * Returns `true` when it accepted and `false` when the page was somewhere
 * else, so a caller can tell "the gate asked" from "the gate did not". Nothing
 * is written by this helper itself: the press reaches `/api/account/reconsent`
 * as the signed-in account, which stamps its own document, and the page's
 * `hardNavigate` home is what moves the URL. A stale account that is NOT
 * offered the button (the id missing, the page changed) fails here by name
 * rather than as a timeout on whatever the spec tried to do next.
 *
 * Exported so a spec that reaches the gate some other way (a direct visit to
 * `/re-consent`, a first authed navigation after a sign-in that landed on a
 * public page) can use the same press.
 *
 * @param {object} page   Playwright page.
 * @param {{timeout?: number, handoffTimeout?: number}} [options]
 *   `timeout` is the patience for the Accept button; `handoffTimeout` is the
 *   patience for the URL leaving /re-consent afterwards.
 * @returns {Promise<boolean>}
 */
export async function acceptReConsentIfAsked(
  page,
  { timeout = WAIT_MS, handoffTimeout = SIGN_IN_HANDOFF_MS } = {},
) {
  if (new URL(page.url()).pathname !== RE_CONSENT_PATH) return false;
  const accept = page.getByTestId("reconsent-accept");
  await accept.waitFor({ timeout }).catch((err) => {
    throw new Error(
      `the browser is on ${RE_CONSENT_PATH} but no Accept button carried the ` +
        "reconsent-accept test id within " +
        `${timeout}ms. ReConsentActions in src/app/re-consent renders it for every ` +
        "account the gate admits, so either the id moved or the page rendered " +
        `something else. ${err.message}`,
    );
  });
  await waitForHydration(page, '[data-testid="reconsent-accept"]', { timeout });
  await accept.click();
  await page.waitForURL((url) => url.pathname !== RE_CONSENT_PATH, {
    timeout: handoffTimeout,
    waitUntil: "domcontentloaded",
  });
  return true;
}

/**
 * Which state the Join requests page (src/app/(app)/admin/(admin-only)/page.tsx)
 * is drawing at this moment, from what the page itself draws, read once and
 * never waited for: so a timeout above names itself the next time it happens.
 * States and the page's own error message only, never a card's text, a name
 * or an address, because these logs are public. It only describes: no retry,
 * no reload, no longer wait.
 */
async function joinRequestsState(page) {
  try {
    const path = new URL(page.url()).pathname;
    if (path !== "/admin") return `The page was not on Join requests: it ended on ${path}`;
    const seen = [];
    const failed = page.getByText("Couldn't load the join requests:", { exact: false });
    if ((await failed.count()) > 0) {
      // By kind, never the page's own words: a load error can carry anything a
      // service chose to say, and the log is public.
      const text = ((await failed.first().textContent()) ?? "").toLowerCase();
      const kind = /permission|insufficient/.test(text)
        ? "permission"
        : /unavailable|offline|network|timeout|deadline/.test(text)
          ? "unavailable"
          : "other";
      seen.push(`failed (kind: ${kind})`);
    }
    if ((await page.getByText("Loading join requests…", { exact: true }).count()) > 0) {
      seen.push('still loading ("Loading join requests…")');
    }
    if ((await page.getByRole("heading", { name: "Nobody is waiting", exact: true }).count()) > 0) {
      seen.push('empty ("Nobody is waiting")');
    }
    if (seen.length === 0) return "Join requests drew none of its states (loading, failed or empty)";
    return `Join requests was ${seen.join(" and ")}`;
  } catch (err) {
    return `Join requests' state could not be read (${err.message})`;
  }
}

/** A path with each segment that carries a percent-encoded character blanked. */
const blankEncoded = (path) => path.replace(/[^/]*%[0-9a-f]{2}[^/]*/gi, "<encoded>");

/**
 * A page's own console errors and warnings and its failed requests, kept from
 * the moment this is called, as short lines with no address or long id in
 * them. Used by the approve helper so a card that stays says what the page
 * logged, which the page's screenshot (off by default) cannot.
 *
 * WHAT IS AND IS NOT BLANKED. A console message is kept only up to its first
 * colon (an error's name, not its text, which is where a rendered name or an
 * address would sit). A request or response is kept as method, path and
 * status, never a query string, and a path segment carrying a percent-encoded
 * character (an encoded address) is blanked. Any address that does appear and
 * any run of 20 or more id characters is blanked as well. A person's NAME is
 * not recognised anywhere, which is why message text is cut rather than
 * filtered.
 */
export function recordPageTroubles(page, { max = 8 } = {}) {
  const lines = [];
  const clean = (text) =>
    String(text)
      .replace(/\S+@\S+/g, "<address>")
      .replace(/[A-Za-z0-9_-]{20,}/g, "…")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
  const add = (line) => {
    if (lines.length < max) lines.push(clean(line));
  };
  const onConsole = (message) => {
    const type = message.type();
    if (type === "error" || type === "warning") add(`console ${type}: ${String(message.text()).split(":")[0]}`);
  };
  const onFailed = (request) => {
    // The path alone: a query string can carry an address or a token.
    let path = "";
    try {
      path = new URL(request.url()).pathname;
    } catch {
      // An address that does not parse is left unnamed.
    }
    add(`request failed: ${request.method()} ${blankEncoded(path)} ${request.failure()?.errorText ?? ""}`);
  };
  const onResponse = (response) => {
    if (response.status() < 400) return;
    let path = "";
    try {
      path = new URL(response.url()).pathname;
    } catch {
      // As above.
    }
    add(`response ${response.status()}: ${response.request().method()} ${blankEncoded(path)}`);
  };
  page.on("console", onConsole);
  page.on("requestfailed", onFailed);
  page.on("response", onResponse);
  return {
    lines: () => [...lines],
    stop: () => {
      page.off("console", onConsole);
      page.off("requestfailed", onFailed);
      page.off("response", onResponse);
    },
  };
}

/**
 * What one join request's card and the queue around it show, in words, for a
 * failure message: the card's button label, any alert on the card, whether
 * the queue says it could not load, and how many cards stand. No name or
 * address is read out.
 */
async function approvalCardState(page, card) {
  try {
    const parts = [];
    const button = card.getByTestId("approval-approve");
    if ((await button.count()) > 0) {
      const label = ((await button.first().textContent()) ?? "").replace(/\s+/g, " ").trim();
      parts.push(`the card's button reads "${label}" and is ${(await button.first().isDisabled()) ? "disabled" : "enabled"}`);
    } else {
      parts.push("the card has no Approve button");
    }
    const alert = card.getByRole("alert");
    if ((await alert.count()) > 0) {
      // Only the card's own fixed copy is quoted; anything else is counted, not read out.
      const said = ((await alert.first().textContent()) ?? "").replace(/\s+/g, " ").trim();
      parts.push(
        said === "That did not approve. Try again."
          ? `the card says "${said}"`
          : `the card shows an alert of ${said.length} characters`,
      );
    }
    parts.push(await joinRequestsState(page));
    const refresh = page.getByRole("button", { name: /^Refresh(ing…)?$/ });
    if ((await refresh.count()) > 0) parts.push(`the queue's refresh button reads "${(await refresh.first().textContent())?.trim()}"`);
    parts.push(`${await page.getByTestId("approval-card").count()} card(s) stand`);
    return parts.join("; ");
  } catch (err) {
    return `the card's state could not be read (${err.message})`;
  }
}

/**
 * Approves one waiting applicant through the real Approvals page, as whichever
 * admin is already signed in on this page.
 *
 * Through the page rather than through the Admin SDK on purpose: a fixture
 * that flipped the document itself would prove the rest of a journey while
 * leaving the one screen a committee actually uses untested, and the harness
 * is forbidden from writing a role anyway. So the admin presses Approve, the
 * same as a person.
 *
 * The card is found by its address, which is unique per fixture account, and
 * the queue is paged through to reach it: it shows twenty at a time, newest
 * first, and a shared target can have another run's applicants sitting above
 * this one.
 *
 * ## Press Approve, and let the card leave on its own
 *
 * The queue is a ONE-SHOT read rather than a live listener: `useOneShotList`
 * in src/features/admin/adminList.tsx fetches with `getDocs` on mount and
 * re-reads when its `reload()` is called. The Approvals page now hands that
 * `reload` to each card, so a card whose Approve has landed asks for the
 * re-read itself and the row goes with it. Waiting for the detach is therefore
 * the page agreeing the write happened, and no Refresh press is needed: an
 * earlier version of this helper pressed Refresh in a retry loop because the
 * page left the approved applicant sitting there under a stuck "Approving…"
 * button, which is the defect that fix closed.
 */
export async function approvePendingApplicant(page, origin, { email }) {
  await page.goto(`${origin}/admin`, { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("approval-card").filter({ hasText: email }).first();
  await page
    .getByTestId("approval-card")
    .first()
    .waitFor({ timeout: WAIT_MS })
    .catch(async (err) => {
      throw new Error(
        `no approval cards appeared on ${origin}/admin within ${WAIT_MS}ms. Either ` +
          `${email} is not waiting for approval, or the signed-in account is not an ` +
          `admin and the page redirected. ${await joinRequestsState(page)}. ${err.message}`,
      );
    });
  // Ten presses is two hundred applications, which is more than a queue ever
  // holds; the loop stops early on the card or on a queue with no more pages.
  // Load more pages rows the page has already fetched, so the next twenty
  // render on the click rather than after a round trip.
  const pageRenderMs = 5_000;
  const loadMore = page.getByRole("button", { name: "Load more" });
  for (let press = 0; press < 10; press += 1) {
    if ((await card.count()) > 0) break;
    if ((await loadMore.count()) === 0) break;
    const before = await page.getByTestId("approval-card").count();
    await loadMore.click();
    await page
      .getByTestId("approval-card")
      .nth(before)
      .waitFor({ timeout: pageRenderMs })
      .catch(() => {});
  }
  await card.waitFor({ timeout: WAIT_MS }).catch((err) => {
    throw new Error(
      `no approval card for ${email} appeared on ${origin}/admin within ${WAIT_MS}ms, ` +
        "with every page of the queue loaded. Either the account is not waiting for " +
        `approval, or somebody has already decided it. ${err.message}`,
    );
  });
  // What the page logs from the press on, kept for the failure message below.
  const troubles = recordPageTroubles(page);
  await card.getByTestId("approval-approve").click();

  await card.waitFor({ state: "detached", timeout: WAIT_MS }).catch(async (err) => {
    const state = await approvalCardState(page, card);
    const logged = troubles.lines();
    troubles.stop();
    throw new Error(
      `the approval card for ${email} was still on the queue ${WAIT_MS}ms after ` +
        "Approve, so either the write did not land or the page stopped re-reading " +
        "after it. The queue is a one-shot getDocs list (useOneShotList in " +
        "src/features/admin/adminList.tsx) and the card asks it to re-read once the " +
        `approval has landed, so both failures look the same from here. At that moment ${state}. ` +
        `The page logged since the press: ${logged.length > 0 ? logged.join(" | ") : "nothing"}. ${err.message}`,
    );
  });
  troubles.stop();
}

// ---------------------------------------------------------------------------
// What the page itself was told
// ---------------------------------------------------------------------------

/**
 * Records the answers a PAGE received from one GET route, so a spec can hold
 * what the page drew to what the page was told.
 *
 * WHY NOT A SECOND FETCH. A spec that draws a block from the page and then
 * fetches the same route itself compares two reads made seconds apart. Where
 * the answer comes from rows other runs can change, and every shard of the
 * suite writes the same database, the two can differ with nothing wrong: an
 * application form opened or closed between them moves "What's next" on
 * Home. The page's own response is the answer its drawing was made from.
 *
 * Install it BEFORE the navigation that makes the request (a listener added
 * afterwards sees nothing of it). `latest()` is the newest answer received so
 * far, as `{ status, body }` with the body parsed when it is JSON, or null
 * when the page has received none; it waits for every body still being read.
 * `count()` says how many answers have arrived, for a message that names what
 * was seen. `stop()` removes the listener.
 *
 * Matched on the path alone, so a query string does not hide an answer.
 */
export function recordPageResponses(page, pathname) {
  const reads = [];
  const onResponse = (response) => {
    let url;
    try {
      url = new URL(response.url());
    } catch {
      return;
    }
    if (url.pathname !== pathname || response.request().method() !== "GET") return;
    const status = response.status();
    reads.push(
      response
        .text()
        .then((text) => {
          let body = text;
          try {
            body = JSON.parse(text);
          } catch {
            // Not JSON: kept as the words it is.
          }
          return { status, body };
        })
        // A body that cannot be read (the page navigated away mid-read) is not an answer.
        .catch(() => null),
    );
  };
  page.on("response", onResponse);
  return {
    async latest() {
      const answers = (await Promise.all(reads)).filter(Boolean);
      return answers.length > 0 ? answers[answers.length - 1] : null;
    },
    count: () => reads.length,
    stop: () => page.off("response", onResponse),
  };
}

// ---------------------------------------------------------------------------
// Pointer probe: what a pointer-driven component actually received
// ---------------------------------------------------------------------------

/**
 * Counts the pointer events one element receives and records what was under
 * the pointer at each move, with listeners OUTSIDE React, installed
 * immediately before a drag and read back immediately after it.
 *
 * A painted array cannot tell "the moves never reached the element" (wrong
 * coordinates, something over it, capture sending them elsewhere) from "they
 * reached it and the component dropped them" (a state guard, a remount
 * between the button going down and the first move). The two send you into
 * different files. So the probe resolves the cell the same way the component
 * does, `elementFromPoint` at the event's coordinates, at the same instant,
 * and `sameNode` says whether the element the drag ended on is the one it
 * started on.
 *
 * `cell` is the selector a hit resolves up to, and `keys` the data attributes
 * that name one (`["day", "slot"]` prints `1:7`). A hit outside any cell
 * prints the tag it landed on instead, which is the whole point: `<span>`
 * names the column head that had moved under the pointer.
 *
 * This is a DIAGNOSTIC. It does not make a drag more reliable, and the
 * interaction guard (`tests/e2e-interaction-guard.test.mjs`) is why a spec
 * reaches for this rather than measuring coordinates of its own.
 */
export async function installPointerProbe(page, { target, cell, keys }) {
  await page.evaluate(
    ({ target, cell, keys }) => {
      const el = document.querySelector(target);
      if (!el) return;
      const probe = { downs: 0, moves: 0, ups: 0, node: el, seen: [] };
      window.__pointerProbe = probe;
      const resolve = (e) => {
        const t = document.elementFromPoint(e.clientX, e.clientY);
        const c = t instanceof Element ? t.closest(cell) : null;
        return c
          ? keys.map((k) => c.getAttribute(`data-${k}`)).join(":")
          : `<${t?.tagName?.toLowerCase() ?? "nothing"}>`;
      };
      el.addEventListener("pointerdown", () => (probe.downs += 1));
      el.addEventListener("pointermove", (e) => {
        probe.moves += 1;
        const at = resolve(e);
        if (probe.seen[probe.seen.length - 1] !== at) probe.seen.push(at);
      });
      el.addEventListener("pointerup", () => (probe.ups += 1));
    },
    { target, cell, keys },
  );
}

/** The probe's counts, as one sentence a failure message can carry. */
export async function readPointerProbe(page, { target }) {
  const probe = await page.evaluate((target) => {
    const p = window.__pointerProbe;
    if (!p) return null;
    return {
      downs: p.downs,
      moves: p.moves,
      ups: p.ups,
      seen: p.seen.join(" -> "),
      sameNode: p.node === document.querySelector(target),
    };
  }, target);
  if (!probe) return "the probe was never installed (the target was not in the DOM)";
  return (
    `the element received ${probe.downs} pointerdown, ${probe.moves} pointermove, ` +
    `${probe.ups} pointerup; the pointer crossed ${probe.seen || "nothing"}; ` +
    `the element is ${probe.sameNode ? "the same" : "a DIFFERENT"} node than before`
  );
}

/**
 * THE FOOT OF A SIGNED-IN PAGE, and the page's own words without it.
 *
 * `AppShell` closes `<main>` with a `<footer>` of its own after the page
 * (two links, "Ask the team" and "Anonymous feedback"), so every signed-in page's `<main>` ends
 * with the same words whatever the page is. A spec that reads what a page
 * says "and nothing else" reads it through `pageOwnText`, which is the text
 * content of `<main>` with that last `<footer>` taken out and nothing else
 * taken out, and states the foot separately through `shellFoot`.
 *
 * Found as a reader finds it: the footer that is the last thing in the main
 * column, never a test id. Inside `<main>` a `<footer>` is not a landmark (it
 * has no role, so it takes no accessible name), which is why this is the
 * element and its place rather than a role and a name. Only the LAST child is
 * taken, so a page's own footer, wherever it sits, stays in the page's text.
 */
export const SHELL_FOOT_SELECTOR = "main > footer:last-child";

/** The shell's foot on this page, as a locator. */
export function shellFoot(page) {
  return page.locator(SHELL_FOOT_SELECTOR);
}

/** The name of a member's week page's list of sections, "This week" down its left on a laptop. */
export const WEEK_SECTIONS_NAV = "This week’s sections";

/**
 * OPEN THE SECTION OF A MEMBER'S WEEK THAT HOLDS `control`, so a spec can
 * tick, write or send in it.
 *
 * A week in sections draws one section at a time on a laptop (the page
 * itself 60rem wide or more: `DEFAULT_VIEWPORT` beside the open side menu
 * is), the one chosen in its list of sections, and on a phone opens and
 * closes each section under its own button. A control in a section that is
 * not the open one is hidden, and a role locator does not find a hidden
 * element at all. So this presses the section's row in the list (the same row
 * at both widths: on a laptop it chooses the section, on a phone it opens it)
 * when the control is not showing, and does nothing when it is, or when the
 * page has no list of sections (a week written before sections, or blocks
 * with none, draws everything on the page).
 *
 * It waits first for the page to settle: the list is `aria-busy` until the
 * person's own work has loaded and the page has chosen which section starts
 * open, so the section chosen here is never switched under the spec after.
 * The section that holds the control is found by pressing each row in turn,
 * because a hidden control cannot be asked where it is; a press only shows a
 * section, and nothing is ticked, written or saved by it. Each press waits
 * for the section the row names (`aria-controls`) to show before looking.
 *
 * @param {import('playwright').Page} page
 * @param {import('playwright').Locator} control what the spec is about to act on
 * @param {{ timeout?: number }} [options]
 */
export async function openWeekSectionOf(page, control, { timeout = WAIT_MS } = {}) {
  const sections = page.getByRole("navigation", { name: WEEK_SECTIONS_NAV, exact: true });
  const target = control.first();
  // The week drawn: its list of sections, or, on a week drawn otherwise, the control itself.
  await sections.or(target).first().waitFor({ state: "visible", timeout });
  if ((await sections.count()) === 0) return;
  await page.locator(`nav[aria-label="${WEEK_SECTIONS_NAV}"][aria-busy="true"]`).waitFor({ state: "detached", timeout });
  if (await target.isVisible()) return;
  const rows = sections.locator("button[aria-controls]");
  const count = await rows.count();
  for (let i = 0; i < count; i += 1) {
    const row = rows.nth(i);
    const shows = await row.getAttribute("aria-controls");
    await row.click({ timeout });
    if (shows) await page.locator(`[id="${shows}"]`).waitFor({ state: "visible", timeout });
    if (await target.isVisible()) return;
  }
  throw new Error(`No section of this week shows ${String(control)}.`);
}

/**
 * The text content of `<main>` without the shell's foot, as written (text
 * content, never `innerText`), with its spacing untouched: a spec flattens
 * it the way it flattens every other read.
 */
export async function pageOwnText(page) {
  return page.locator("main").evaluate((main) => {
    const copy = main.cloneNode(true);
    const foot = copy.querySelector(":scope > footer:last-child");
    if (foot) foot.remove();
    return copy.textContent ?? "";
  });
}
