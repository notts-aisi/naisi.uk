"use client";

import { createContext, useContext } from "react";

/**
 * HOW A PRESS ON THE NEXT SESSION'S CARD HAS THE CARD READ AGAIN. The
 * programme page's answers come from its server page, so `router.refresh()`
 * reads them again; Home's come from a route it fetches in the browser
 * (`useNextSessionAnswers`), so Home provides its `reload` here. A press that
 * changes what the card says (a request to be excused sent or withdrawn)
 * calls both. With no provider, nothing more happens.
 */
export const CardRefresh = createContext<(() => void) | null>(null);

const nothing = () => {};

export function useCardRefresh(): () => void {
  return useContext(CardRefresh) ?? nothing;
}

/**
 * HOW A PRESS ON THE CARD HAS THE RUN'S OVERVIEW READ AGAIN: Home and the
 * course page each read it in the browser (`useRunOverview`) and provide its
 * `reload` here. The overview is where the card's session and its meeting
 * link come from, and on an intake's course the link is carried only to
 * somebody who has said they are joining that session online, so a word
 * taken back calls this and the link goes at once. With no provider (See it
 * as, which builds its overview on the server), nothing more happens.
 */
export const OverviewRefresh = createContext<(() => void) | null>(null);

export function useOverviewRefresh(): () => void {
  return useContext(OverviewRefresh) ?? nothing;
}
