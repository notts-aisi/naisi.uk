"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { usePageLinks } from "./pageLinks";

/**
 * A LINK ON A MEMBER'S OWN PAGE THAT "SEE IT AS" CAN DRAW TOO: `next/link`'s
 * `Link`, with the address the page's links give it (`usePageLinks().page`).
 * On a member's own page that is the address itself, so the link is exactly
 * the one it always was. In "See it as" a link to a page that has a "See it
 * as" of its own (the course home, a week, Start here, the Glossary) goes
 * there, for the same reader and group; any other is drawn as the same words
 * in a span that leads nowhere, so nothing on the page leaves the view.
 *
 * The course home's view and its cards import this in place of `next/link`,
 * under the same name, so each link reads as it did.
 */
export default function PageLink({ href, className, children, ...rest }: ComponentProps<typeof Link> & { href: string }) {
  const to = usePageLinks().page(href);
  if (to === null) return <span className={className}>{children}</span>;
  return (
    <Link href={to} className={className} {...rest}>
      {children}
    </Link>
  );
}
