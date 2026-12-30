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
 * Held only when the variable is exactly "true". Anything else, absent
 * included, is not held: the unit tests, the emulator suite and the checks'
 * own build set nothing and behave exactly as before.
 *
 * NOT held, on purpose: recording a decision without sending it; a reminder,
 * more time or a withdrawal of an offer already sent; a place given by hand
 * (not an offer); anything on a course of the older combined form. The words
 * a held send is refused with are `OFFERS_WAIT_FOR_CERTIFICATE_RULE`
 * (`./certificateRuleWords.ts`). `docs/applications.md` says what lifts it.
 */
export function offersWaitForCertificateRule(): boolean {
  return process.env.INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE === "true";
}
