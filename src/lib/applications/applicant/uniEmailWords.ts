/**
 * WHAT A WAITING ACCOUNT IS TOLD when it adds or changes its university address from "Confirm it now" (the words
 * only: `uniEmailChange.ts` is the writer and `ConfirmEmailButton.tsx` the screen).
 *
 * One sentence is the site's own, written once elsewhere and repeated here word for word because the profile form is a
 * client component: the lock after a bounce (`src/features/profile/ProfileForm.tsx`). `tests/intake-waiting-address.test.mjs`
 * holds it equal to its original. There is no sentence for an address another account holds: saying so here would
 * tell any waiting account whether an address has an account.
 */

/** The lock after a bounce: the profile form's own sentence. */
export const UNI_EMAIL_LOCKED =
  "To prevent abuse, we've temporarily locked email changes on this account. If you need to update your university email before it unlocks, email ai-safety@uonsu.com from the address you'd like us to use and we'll verify and make the change manually.";

/** The caller's address is already confirmed: it is not changed from here. */
export const UNI_EMAIL_ALREADY_CONFIRMED = "Your university email is already confirmed.";

/** The caller is already approved: they change their address on their profile, as they always have. */
export const UNI_EMAIL_CHANGE_ON_PROFILE = "You can change your university email on your profile.";

/** The account has no profile yet. */
export const UNI_EMAIL_JOIN_FIRST = "Finish setting up your account first, then add your university email.";

/** The line above the field for an account with no university address. */
export const ADD_ADDRESS_LINE = "If you have a University of Nottingham email address, add it and confirm it.";
export const ADDRESS_LABEL = "University email";
export const USE_DIFFERENT_ADDRESS = "Use a different address";
export const CANCEL_DIFFERENT_ADDRESS = "Cancel";
