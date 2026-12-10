import { safeFunnelReturn } from "@/lib/authReturn";
import type { AboutYou } from "../../model";

/**
 * WHAT THE "Confirm it now" BUTTON DOES, beside "once your university email is confirmed". It builds no
 * confirmation of its own: confirming is the site's one flow (`POST /api/verify-email/send` emails the link,
 * `/verify-email/<id>` is where the link lands).
 *
 *  - The account HAS a university email that is not confirmed: the button starts that flow for `address`
 *    (`preferredName` greets them in the email), and asks the landing page to offer the way back, `back`.
 *  - The account has NONE: there is nothing to confirm yet, so `address` is null, the two sentences say only what is
 *    true of it ("once we’ve checked your account"), and the button draws a small form that adds an address
 *    (`POST /api/admissions/applications/me/university-email`, `applicant/uniEmailChange.ts`).
 *
 * `back` is a path on this site, held to the funnel allowlist (`safeFunnelReturn`), or null. The route that sends the
 * link and the page it lands on hold it to the same list again.
 *
 * Null when the address is already confirmed: nothing to press.
 *
 * Pure.
 */
export type ConfirmTarget = { address: string | null; preferredName: string; back: string | null };

export function confirmTargetOf(about: Pick<AboutYou, "universityEmail" | "universityEmailVerified" | "preferredName">, backPath: string): ConfirmTarget | null {
  if (about.universityEmailVerified) return null;
  return { address: about.universityEmail.trim() || null, preferredName: about.preferredName, back: safeFunnelReturn(backPath) };
}
