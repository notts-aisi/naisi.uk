"use client";

import { createContext, useContext, type ReactNode } from "react";
import { weekHref } from "./links";

/**
 * WHERE A WEEK PAGE'S OWN LINKS GO: to another week of the run ("Week 3"),
 * to its Start here and Glossary, back to the run's home (the course's name
 * at the top), and to the progress page. On the member's own pages, their
 * own addresses under `/learn` (the default); in "See it as", the same pages
 * drawn for the same reader, so following a link never leaves the view, and
 * null for a page with no "See it as" of its own (the run's home, progress),
 * which the page then draws as words that lead nowhere.
 */
export type PageLinks = {
  week: (runId: string, weekNumber: number) => string;
  guide: (runId: string, page: "start-here" | "glossary") => string;
  /** The way back from the week: the run's home, or My programmes before groups go out. */
  home: (runId: string, beforeGroups: boolean) => string | null;
  progress: (runId: string) => string | null;
};

export const MEMBER_PAGE_LINKS: PageLinks = {
  week: weekHref,
  guide: (runId, page) => `/learn/${encodeURIComponent(runId)}/${page}`,
  // Before groups go out the run's home is not theirs yet: back is My programmes.
  home: (runId, beforeGroups) => (beforeGroups ? "/learn" : `/learn/${encodeURIComponent(runId)}`),
  progress: (runId) => `/learn/${encodeURIComponent(runId)}/progress`,
};

const PageLinksContext = createContext<PageLinks>(MEMBER_PAGE_LINKS);

export function usePageLinks(): PageLinks {
  return useContext(PageLinksContext);
}

export function PageLinksProvider({ links, children }: { links: PageLinks; children: ReactNode }) {
  return <PageLinksContext.Provider value={links}>{children}</PageLinksContext.Provider>;
}
