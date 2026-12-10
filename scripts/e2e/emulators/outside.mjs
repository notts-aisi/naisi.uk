/**
 * WHAT COUNTS AS "OUTSIDE" IN THE EMULATOR BROWSER SUITE, in one place for the
 * browser's recorder, the runner and the unit test of the server's blocker.
 *
 * Nothing may leave this machine in this mode: the server's own blocker
 * (`preload.cjs`) refuses and records every outbound connection to another
 * host, and every browser context refuses and records every request to
 * another host. The run fails on any record that is not on the allowlist
 * below. Only the host is ever recorded, never a path or a body.
 */

/** Hosts that are this machine. */
const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]", "::1", "::ffff:127.0.0.1"]);

export const isLocalHost = (host) => LOCAL.has(String(host ?? "").toLowerCase());

/**
 * The hosts a browser request may reach in this mode that are not this
 * machine, each with why. Empty: the built pages load nothing from outside
 * (the reCAPTCHA script, which a page asks Google for, is answered inside the
 * browser by the harness's own stub before it can leave, and so never
 * reaches this check).
 */
export const OUTSIDE_ALLOWLIST = [];

/** The hosts in `seen` that are neither this machine nor on the allowlist. */
export function unallowedHosts(seen, allowlist = OUTSIDE_ALLOWLIST) {
  const allowed = new Set(allowlist.map((entry) => entry.host));
  return [...new Set(seen.filter((host) => host && !isLocalHost(host) && !allowed.has(host)))].sort();
}
