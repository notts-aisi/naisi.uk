import { Fragment } from "react";
import Link from "next/link";
import type { GuideLinks } from "@/lib/courses/guide/model";
import { GLOSSARY, START_HERE } from "@/lib/courses/guide/words";
import styles from "./guide.module.css";

/**
 * The way to a programme's Start here and Glossary under a week's title
 * ("Start here · Glossary"). Each page is linked
 * only when the run has its document; with neither, nothing is drawn. The
 * programme page's card is `../AboutThisCourse.tsx`.
 */

function hrefs(runId: string) {
  const base = `/learn/${encodeURIComponent(runId)}`;
  return { startHere: `${base}/start-here`, glossary: `${base}/glossary` };
}

/**
 * "Start here · Glossary" under a week's title. `hrefOf` says where each goes
 * when the page is not the member's own ("See it as"); the member's own
 * addresses otherwise.
 */
export function WeekGuideLinks({
  runId,
  links,
  hrefOf = null,
}: {
  runId: string;
  links: GuideLinks | null;
  hrefOf?: ((page: "start-here" | "glossary") => string) | null;
}) {
  if (!links) return null;
  const href = hrefOf ? { startHere: hrefOf("start-here"), glossary: hrefOf("glossary") } : hrefs(runId);
  const items = [
    ...(links.startHere ? [{ key: "start-here", href: href.startHere, label: START_HERE }] : []),
    ...(links.glossaryTerms !== null ? [{ key: "glossary", href: href.glossary, label: GLOSSARY }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <p className={styles.weekLinks}>
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {index > 0 && <span aria-hidden="true">·</span>}
          <Link className={styles.weekLink} href={item.href}>
            {item.label}
          </Link>
        </Fragment>
      ))}
    </p>
  );
}
