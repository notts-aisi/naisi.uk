import "server-only";

/**
 * WHETHER OFFERS OF A PLACE ON A COURSE THAT TAKES ITS OWN APPLICATIONS ARE
 * HELD: the one question every path that sends such an offer asks first.
 *
 * An offer carries the certificate's rule for its course, and until each
 * course has certificate settings of its own there is no rule to carry. So
 * the site that people use holds every such offer, and the staging site does
 * not, so offers can still be tried there. Which is which is one server-only
 * setting in the hosting config (`apphosting.yaml` says "true",
 * `apphosting.dev.yaml` says "false"), read here and nowhere else.
 *
 * HELD UNLESS TOLD NOT TO, in a production build: held when the variable is
 * exactly "true", or when this is a production build and the variable is not
 * exactly "false". So a live build that never received the value, or
 * received a mistyped one, holds: the tree's pattern for a setting the live
 * site cannot do without (`src/lib/recaptcha/server.ts`). Outside a
 * production build (`next dev`, the unit tests) only "true" holds. Every
 * production build that is not the live site says "false" itself: the
 * staging backend's hosting file, and the servers the two browser runners
 * start (`scripts/e2e/run.mjs`, `scripts/run-e2e-emulators.mjs`).
 *
 * A production build holding for want of a value says so once in the
 * server's log, without the value. Said at the first ask, not when the
 * module loads: the build loads route modules without the runtime-only
 * variables, so a line at load would be printed by every live build.
 *
 * HELD: every send of a place, an invitation to a course joined by invitation
 * (it is accepted on the person's own page, so it offers a place), either's
 * email sent again, and a reminder of an offer (the offer's email with a line
 * above it). NOT held, on purpose: recording a decision without sending it;
 * more time or a withdrawal of an offer already sent; a place given by hand
 * (it asks no answer and is not an offer); a test email to the presser;
 * anything on a course of the older combined form. The words a held send is
 * refused with are in `./certificateRuleWords.ts`. Nothing held goes by
 * itself later: a decision waits in Ready to send for a new press.
 * `docs/applications.md` says what lifts it.
 */
export function offersWaitForCertificateRule(): boolean {
  const value = process.env.INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE;
  if (value === "true") return true;
  if (value === "false") return false;
  if (process.env.NODE_ENV !== "production") return false;
  sayOnce(value === undefined ? "absent" : "mistyped");
  return true;
}

/** Process-wide, so a module bundled into more than one route still says each line once. */
const SAID = Symbol.for("naisi.offersWaitForCertificateRule.said");

function sayOnce(why: "absent" | "mistyped"): void {
  const store = globalThis as unknown as Record<symbol, Set<string> | undefined>;
  const said = (store[SAID] ??= new Set<string>());
  if (said.has(why)) return;
  said.add(why);
  console.warn(
    why === "absent"
      ? "[offers] INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE is not set in this production build, so offers of a place on a course that takes its own applications are held. Set it to \"true\" or \"false\" in the hosting config."
      : "[offers] INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE is set to neither \"true\" nor \"false\" in this production build, so offers of a place on a course that takes its own applications are held. Set it to \"true\" or \"false\" in the hosting config.",
  );
}
