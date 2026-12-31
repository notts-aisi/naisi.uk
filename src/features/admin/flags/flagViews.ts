import type { ViewLink } from "@/components/ui/ViewLinks";

/**
 * THE FLAGS PAGE'S TWO VIEWS, by address: Every flag, and Suggested for the
 * committee. Pure, so the page on the server and the links in the browser
 * read the same.
 */

export type FlagsView = "every" | "suggested";

/** The Flags page's address for each of its views. */
export const FLAGS_VIEW_HREF: Record<FlagsView, string> = {
  every: "/admin/flags",
  suggested: "/admin/flags?view=suggested",
};

/** A person's record, reached from Every flag: its crumb leads back to Flags. */
export const recordFromFlags = (uid: string) => `/admin/members/${encodeURIComponent(uid)}?from=flags`;

/** A person's record, reached from Suggested for the committee: its crumb leads back to that view. */
export const recordFromSuggested = (uid: string) => `/admin/members/${encodeURIComponent(uid)}?from=suggested`;

/** The view an address asks for: the second view only when it says so, else every flag. */
export function flagsViewOf(value: string | string[] | undefined): FlagsView {
  return (Array.isArray(value) ? value[0] : value) === "suggested" ? "suggested" : "every";
}

/** The two views' links, with how many people the second lists once that is known. */
export function flagsViewLinks(count: number | null): ViewLink[] {
  return [
    { key: "every", label: "Every flag", href: FLAGS_VIEW_HREF.every },
    { key: "suggested", label: "Suggested for the committee", href: FLAGS_VIEW_HREF.suggested, ...(count === null ? {} : { count }) },
  ];
}
