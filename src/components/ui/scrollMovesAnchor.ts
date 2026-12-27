/**
 * WHETHER A SCROLL MOVED AN ANCHOR ON THE SCREEN. A menu that hangs from a
 * control closes when that control moves under it: when the page itself
 * scrolls, or a box that holds the control does. A scroll in a box beside it
 * (the menu's own list of choices, the site's navigation bringing its current
 * page into view) leaves the control where it was, so the menu stays open.
 *
 * `target` is a scroll event's target; the document and the window have no
 * box of their own, and a scroll of either moves everything.
 */
export function scrollMovesAnchor(
  target: EventTarget | null,
  anchor: { nodeType?: number } | null,
): boolean {
  if (target === null || anchor === null) return true;
  const box = target as { contains?: (other: unknown) => boolean };
  if (typeof box.contains !== "function") return true;
  return box.contains(anchor);
}
