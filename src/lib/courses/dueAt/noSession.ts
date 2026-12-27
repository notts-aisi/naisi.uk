/**
 * WHETHER A TAUGHT WEEK OF A PLAN HAS A SESSION: the one reader of the mark a
 * week with no session carries (`sessions: "none"` on its plan entry, written
 * by an intake's dates for a project week and kept by the Weeks tab's steps).
 *
 * A week with the mark has no session: no register, no line for anybody, and
 * nothing it counts as. Every week with no mark, which is every week stored
 * before the mark existed, has its session as it always had.
 * `resolveSessions` (`../sessions.ts`) skips a week through this, and every
 * reader of a group's sessions reads the week as having none from there.
 *
 * Pure, and imports nothing, so the resolver can ask it without reaching the
 * rest of this module.
 */
export function weekHasSession(entry: { sessions?: unknown }): boolean {
  return entry.sessions !== "none";
}
