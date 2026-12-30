"use client";

import { useEffect, useRef, type RefObject } from "react";
import { overlayEntryOnTop } from "@/hooks/useHistoryDismiss";

/**
 * THE BROWSER'S BACK ON THE WEEK EDITOR (a swipe, a mouse's back button):
 * a move inside the site, so the browser gives no warning of its own. While
 * anything is unsaved the page keeps one entry of its own on top of the
 * history, at its own address; Back takes that entry off, the page puts it
 * back and asks the page's own question ("Leave without saving?"), and
 * leaving goes where Back would have gone. Once nothing is unsaved the entry
 * is taken off again, so Back then leaves at the first press, as on any page.
 *
 * The entry holds the history's state as it was (the router keeps its own
 * there) and one mark that it is the editor's: never anything typed. The
 * mark is how a move that lands back ON the entry (the question's own
 * dialog closing, which puts an entry above it and takes it off again,
 * `useHistoryDismiss`) is told apart from a Back past it.
 *
 * `ask(leave)` opens the page's question; `leave` is what its "Leave without
 * saving" does. `onPurpose` is the page's own: true once the person chose to
 * leave, so nothing is asked again on the way out. `elsewhere()` is where to
 * go when the history holds nothing before the editor (a tab opened on it):
 * Back has nowhere to go there, so leaving goes to the page's own way out
 * rather than nowhere, and the close-tab warning is never left off with the
 * typing still on the page.
 */
const OWN_ENTRY = "__naisiWeekEditor";

function stateNow(): Record<string, unknown> {
  const state: unknown = window.history.state;
  return state !== null && typeof state === "object" ? (state as Record<string, unknown>) : {};
}

const onOwnEntry = () => stateNow()[OWN_ENTRY] === true;

/** The page's own entry, on top of the history. */
const putOwnEntry = () => window.history.pushState({ ...stateNow(), [OWN_ENTRY]: true }, "");

export function useBackGuard(unsaved: boolean, onPurpose: RefObject<boolean>, ask: (leave: () => void) => void, elsewhere: () => void): void {
  const guard = useRef<"none" | "held" | "dropping">("none");
  const unsavedNow = useRef(unsaved);
  // Leaving, waiting for the question's own entry to come off first: back where Back would have gone, or elsewhere.
  const leaving = useRef<"back" | "elsewhere" | null>(null);
  const askNow = useRef(ask);
  const elsewhereNow = useRef(elsewhere);
  useEffect(() => {
    askNow.current = ask;
    elsewhereNow.current = elsewhere;
  });

  useEffect(() => {
    unsavedNow.current = unsaved;
    if (unsaved && guard.current === "none") {
      putOwnEntry();
      guard.current = "held";
    } else if (!unsaved && guard.current === "held") {
      guard.current = "dropping";
      window.history.back();
    }
  }, [unsaved]);

  useEffect(() => {
    const onMove = () => {
      if (leaving.current) {
        // The question's entry is off: back past the page's own entry and the page, where Back would have gone.
        if (onOwnEntry()) {
          const where = leaving.current;
          leaving.current = null;
          if (where === "back") window.history.go(-2);
          else elsewhereNow.current();
        }
        return;
      }
      // Landed on the page's own entry: an entry above it came off (a dialog closing), not a Back past the page.
      if (onOwnEntry()) return;
      if (guard.current === "dropping") {
        guard.current = "none";
        // Typed again while the entry was coming off: it goes back on.
        if (unsavedNow.current) {
          putOwnEntry();
          guard.current = "held";
        }
        return;
      }
      if (guard.current !== "held" || onPurpose.current) return;
      putOwnEntry();
      // With the page's own entry back on (nothing after it), the history holds the editor's two entries and
      // whatever came before: with nothing before, Back has nowhere to go.
      const where = window.history.length > 2 ? "back" : "elsewhere";
      askNow.current(() => {
        if (overlayEntryOnTop()) leaving.current = where;
        else if (where === "back") window.history.go(-2);
        else elsewhereNow.current();
      });
    };
    window.addEventListener("popstate", onMove);
    return () => window.removeEventListener("popstate", onMove);
  }, [onPurpose]);
}
