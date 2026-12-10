import { safeFunnelReturn } from "@/lib/authReturn";
import type { AboutYou } from "../../model";

/**
 * WHERE SOMEBODY CONFIRMS A UNIVERSITY EMAIL, for the "Confirm it now" button beside
 * "once your university email is confirmed". It builds nothing new: confirming is the
 * site's one flow (`POST /api/verify-email/send` emails the link, `/verify-email/<id>`
 * is where the link lands). This only says which of two things the button does:
 *
 *  - the account HAS a university email that is not confirmed: the button starts that
 *    flow for `address` (`preferredName` greets them in the email);
 *  - the account has NONE: the button goes to `addHref`, the register page's profile
 *    step, where one is added, with the page they were on as the way back. The way back
 *    is accepted only if it is a path this site's funnel allowlist knows
 *    (`safeFunnelReturn`), and otherwise there is none.
 *
 * Null when the address is already confirmed: nothing to press.
 *
 * Pure.
 */
export type ConfirmTarget = { address: string | null; preferredName: string; addHref: string };

export function confirmTargetOf(about: Pick<AboutYou, "universityEmail" | "universityEmailVerified" | "preferredName">, backPath: string): ConfirmTarget | null {
  if (about.universityEmailVerified) return null;
  const address = about.universityEmail.trim();
  const back = safeFunnelReturn(backPath);
  return {
    address: address || null,
    preferredName: about.preferredName,
    addHref: back ? `/register?next=${encodeURIComponent(back)}` : "/register",
  };
}
