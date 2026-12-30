"use client";

import { Runs } from "@/features/courses/weekBlocks/Prose";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { NOT_COUNTED, itemsWords } from "@/lib/courses/memberPageWords";
import { SOURCE_KIND_LABEL, type GoFurtherBlock, type GoFurtherItem } from "@/lib/courses/weekBlocks/model";
import { safeSourceUrl, type Prose } from "@/lib/courses/weekBlocks/prose";
import { GO_FURTHER_WORDS } from "@/lib/courses/weekEditor/words/goFurther";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import styles from "./goFurther.module.css";
import type { KindFields, KindProps } from "./types";

/** Where each of Go further's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<GoFurtherBlock> = {
  heading: { place: "page", why: "typed in place where a participant reads it; empty, the page reads “Go further (optional)”" },
  intro: { place: "page", why: "its opening words, typed in place under the heading through the one slot for words with marks" },
  items: {
    place: "panel",
    why: "its pieces, as the panel's list: each added, put in order and taken out there, and pressed for its settings (its link first, then a reading's fields and its line on why)",
  },
};

/**
 * A piece's link as the page draws it: only an https address the week's
 * reader keeps (`safeSourceUrl`), and then only under the scheme written
 * here, from the parsed address's host and the rest. Nothing typed chooses
 * what kind of address the link is; null draws the title with no link.
 */
function pieceHref(typed: string): string | null {
  const kept = safeSourceUrl(typed.trim());
  if (kept === null) return null;
  let url: URL;
  try {
    url = new URL(kept);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.host) return null;
  return "https://" + url.host + url.pathname + url.search + url.hash;
}

/**
 * GO FURTHER ON THE EDITOR'S PAGE, at the top of the week or inside a
 * section, drawn as the member's page draws it open (the member's own
 * classes): its heading and its opening words typed in place, the count,
 * "Not counted in your time or progress." and each piece as a participant
 * reads it, inert: nothing in a piece is typed, pressed or opened here. The
 * pieces are added, put in order, taken out and set in the panel
 * (`panels/goFurther.tsx`). On the member's page it starts closed; here it is
 * drawn open, so its words can be typed.
 */
export default function GoFurtherKind({ block, ctx }: KindProps<GoFurtherBlock>) {
  return (
    <div className={blockStyles.goFurther}>
      <div className={blockStyles.goDetails}>
        <div className={`${blockStyles.goSummary} ${styles.head}`}>
          <h2 className={`${blockStyles.goTitle} ${styles.title}`}>
            <LineSlot
              value={block.heading}
              onChange={(heading) => ctx.setBlock(block.id, { ...block, heading })}
              label={GO_FURTHER_WORDS.headingLabel}
              max={ctx.limits.goFurtherHeading}
              readOnly={ctx.readOnly}
              placeholder={GO_FURTHER_WORDS.headingPlaceholder}
            />
          </h2>
          <span className={blockStyles.goCount}>{itemsWords(block.items.length)}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`${blockStyles.goChevron} ${styles.chevronOpen}`}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </div>
        <div className={blockStyles.goBody}>
          <ProseSlot
            value={block.intro}
            onChange={(intro: Prose) => ctx.setBlock(block.id, { ...block, intro })}
            label={GO_FURTHER_WORDS.introLabel}
            holds={{ lists: true }}
            readOnly={ctx.readOnly}
            className={blockStyles.body}
            placeholder={GO_FURTHER_WORDS.introPlaceholder}
          />
          <p className={blockStyles.quietLine}>{NOT_COUNTED}</p>
          <ul inert className={blockStyles.goList} role="list">
            {block.items.map((item, index) => (
              <Piece key={index} item={item} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** One piece as a participant reads it: its title as its link (when it has a title), its kind, time, who made it and when, its line on why, what a notebook needs. */
function Piece({ item }: { item: GoFurtherItem }) {
  // A piece with no title of its own has no link: its line carries the links, as the member's page draws it.
  const href = item.title ? pieceHref(item.url) : null;
  const lead = item.lead.trim() ? <span className={blockStyles.sourceLead}>{`${item.lead.trim()} `}</span> : null;
  const byLine = [item.by, item.date]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
  return (
    <li className={blockStyles.goItem}>
      {item.title &&
        (href ? (
          <>
            {lead}
            <a className={blockStyles.sourceTitle} href={href} target="_blank" rel="noopener noreferrer">
              {item.title}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={blockStyles.arrow}>
                <path d="M7 17L17 7M9 7h8v8" />
              </svg>
            </a>
          </>
        ) : (
          <p className={blockStyles.sourceTitlePlain}>
            {lead}
            {item.title}
          </p>
        ))}
      <p className={blockStyles.sourceMeta}>
        <span className={blockStyles.kindPill}>{SOURCE_KIND_LABEL[item.kind]}</span>
        {item.time && <span className={blockStyles.mono}>{item.time}</span>}
        {byLine && <span className={blockStyles.sourceByInline}>{byLine}</span>}
      </p>
      {item.why.length > 0 && (
        <p className={blockStyles.goWhy}>
          <Runs runs={item.why} linkClassName={blockStyles.inlineLink} />
        </p>
      )}
      {item.compute.trim() && <p className={blockStyles.goWhy}>{item.compute.trim()}</p>}
    </li>
  );
}
