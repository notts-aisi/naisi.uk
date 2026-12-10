/**
 * WHERE A TEST EMAIL GOES, said as ONE OF TWO WORDS and never as an address.
 *
 * The three tests a decider sends before an intake may use an email (the
 * confirmation, an outcome email, an email by stage) go to the decider's own
 * address, or, when they say so, to the society's shared inbox. The request
 * carries a WORD (`me` or `shared`), and the server reads the address itself:
 * a request that named an address would be a way to make this site email
 * anybody, so anything but one of the two words is refused, an address
 * included.
 *
 * ## Where the shared address is read
 *
 * From where the site's default reply-to is configured (`EMAIL_DEFAULT_REPLY_TO`,
 * the one place `src/lib/email/send.ts` reads it and every screen that names
 * the society's address draws it from). Unset, or not an address, `shared` is
 * refused in a sentence.
 *
 * ## It counts as a test exactly as one to yourself does
 *
 * Same fingerprint, same unlocking. The record of the test says where it went
 * (`to: "shared"`), as a word. `src/lib/email/audience.ts` is not touched: on a
 * copy of the site that only emails its own testers, a test to the shared
 * inbox is held as any other address is, nothing is recorded, and
 * {@link NOT_DELIVERED_SHARED} says so.
 *
 * Pure: it reads the environment it is handed.
 */

export type TestTo = "me" | "shared";

export const TEST_TO_WORDS: readonly TestTo[] = ["me", "shared"];

/** The first name a stage email test to the shared inbox is drawn with, in place of the first person of the group's. */
export const MADE_UP_FIRST_NAME = "Alex";

export const TEST_TO_REFUSED = "Say whether the test goes to you or to the shared inbox.";
export const NO_SHARED_INBOX = "The society’s shared inbox is not set up on this copy of the site, so a test can only go to you.";
export const NOT_DELIVERED_SHARED =
  "The test was not delivered to the shared inbox, so nothing was recorded. A copy of the site that only emails its own testers holds mail to any other address, this one included.";
export const NOT_DELIVERED_ME = "The test was not delivered to your address, so nothing was recorded.";

/** The request's `to`: absent means `me`; only the two words are read, anything else is refused. */
export function parseTestTo(raw: unknown): { ok: true; value: TestTo } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true, value: "me" };
  return raw === "me" || raw === "shared" ? { ok: true, value: raw } : { ok: false, error: TEST_TO_REFUSED };
}

/** The society's shared inbox, or null when none is set (or what is set is not an address). */
export function sharedInboxAddress(env: Record<string, string | undefined> = process.env): string | null {
  const address = (env.EMAIL_DEFAULT_REPLY_TO ?? "").trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address) ? address : null;
}

export type TestAddress = { ok: true; address: string } | { ok: false; status: 409; error: string };

/** The address a test goes to, from the word and the caller's own session address. */
export function testAddressFor(
  to: TestTo,
  ownEmail: string | null | undefined,
  noOwn: string,
  env: Record<string, string | undefined> = process.env,
): TestAddress {
  if (to === "shared") {
    const shared = sharedInboxAddress(env);
    return shared ? { ok: true, address: shared } : { ok: false, status: 409, error: NO_SHARED_INBOX };
  }
  const own = (ownEmail ?? "").trim();
  return own ? { ok: true, address: own } : { ok: false, status: 409, error: noOwn };
}
