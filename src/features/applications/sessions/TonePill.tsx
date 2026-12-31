import type { ReactNode } from "react";
import Chip from "@/components/ui/Chip";
import type { SessionsTone } from "@/lib/courses/sessionsTab/build";

/**
 * A session's or a week's words as the Sessions tab draws them: in a pill for
 * a state to notice (not finished, tonight, away, online, not here), plain
 * otherwise. The words always say it; the pill's colour never says it alone.
 * No hooks and no state, so By session on the server and By person in the
 * browser draw it alike.
 */
export function TonePill({ tone, children }: { tone: SessionsTone; children: ReactNode }) {
  switch (tone) {
    case "warn":
      return (
        <Chip tone="warning" size="sm">
          {children}
        </Chip>
      );
    case "live":
      return (
        <Chip tone="live" size="sm" dot>
          {children}
        </Chip>
      );
    case "online":
      return (
        <Chip tone="neutral" size="sm">
          {children}
        </Chip>
      );
    case "away":
      return (
        <Chip tone="accent" size="sm">
          {children}
        </Chip>
      );
    case "missed":
      return (
        <Chip tone="danger" size="sm">
          {children}
        </Chip>
      );
    default:
      return <>{children}</>;
  }
}
