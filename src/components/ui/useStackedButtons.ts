"use client";

import { useSyncExternalStore } from "react";
import { maxWidth } from "@/theme/breakpoints";

/** Below this width a dialog's buttons stack, the one that acts on top. */
const STACKED = maxWidth("sm");
const subscribeStacked = (onChange: () => void) => {
  const mq = window.matchMedia(STACKED);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const stackedSnapshot = () => window.matchMedia(STACKED).matches;
const stackedServerSnapshot = () => false;

/**
 * Whether a dialog's buttons stack, as on a phone: then the one that acts is
 * drawn first, on top under the thumb, and the quiet one under it, so the
 * reading order and the Tab order are the order on screen. The kit's own
 * confirm (`ConfirmDialog`) draws its two buttons by it, and so does a
 * dialog that draws its own two. False on the server: a row, as it was.
 */
export function useStackedButtons(): boolean {
  return useSyncExternalStore(subscribeStacked, stackedSnapshot, stackedServerSnapshot);
}
