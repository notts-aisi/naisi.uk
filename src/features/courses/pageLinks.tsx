"use client";

import { createContext, useContext, type ReactNode } from "react";
import { weekHref } from "./links";

/**
 * WHERE A WEEK PAGE'S OWN LINKS GO: to another week of the run ("Week 3"),
 * and to its Start here and Glossary. On the member's own pages, their own
 * addresses under `/learn` (the default); in "See it as", the same pages
 * drawn for the same reader, so following a link never leaves the view.
 */
export type PageLinks = {
  week: (runId: string, weekNumber: number) => string;
  guide: (runId: string, page: "start-here" | "glossary") => string;
};

export const MEMBER_PAGE_LINKS: PageLinks = {
  week: weekHref,
  guide: (runId, page) => `/learn/${encodeURIComponent(runId)}/${page}`,
};

const PageLinksContext = createContext<PageLinks>(MEMBER_PAGE_LINKS);

export function usePageLinks(): PageLinks {
  return useContext(PageLinksContext);
}

export function PageLinksProvider({ links, children }: { links: PageLinks; children: ReactNode }) {
  return <PageLinksContext.Provider value={links}>{children}</PageLinksContext.Provider>;
}
