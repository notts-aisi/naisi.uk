"use client";

import { Runs } from "@/features/courses/weekBlocks/Prose";
import { SourceTitle } from "@/features/courses/weekBlocks/SourceCard";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import weekly from "@/features/courses/weekly/weekly.module.css";
import { doneItemWords } from "@/lib/courses/memberPageWords";
import { timeTextFor } from "@/lib/courses/weekBlocks/minutes";
import { SOURCE_KIND_LABEL, type SourceBlock } from "@/lib/courses/weekBlocks/model";
import { openItHref } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { PARTICIPANT_LINES } from "./participant";
import type { KindFields, KindProps } from "./types";

/** Where each of a reading's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<SourceBlock> = {
  kind: { place: "panel", why: "one of the seven kinds, chosen in the panel (more than four, so the kit's menu)" },
  lead: { place: "panel", why: "the line before its title, typed in the panel so the title's link stays one thing on the page" },
  title: { place: "panel", why: "typed in the panel beside its link, so the card on the page reads as a participant meets it" },
  url: { place: "panel", why: "typed in the panel; changed on a reading people have ticked, it asks whether it is the same reading first" },
  by: { place: "panel", why: "typed in the panel as it should read on the page" },
  date: { place: "panel", why: "typed in the panel beside who made it, as it should read on the page" },
  time: { place: "worked out", why: "the server writes it from its minutes at each Save; the page draws what it will write" },
  compute: { place: "panel", why: "a notebook's needs, typed in the panel for a notebook alone; any other kind keeps none" },
  note: { place: "panel", why: "one line with marks under it, typed in the panel through the one slot for words with marks" },
  minutes: { place: "panel", why: "a whole number in the panel, or none (no key)" },
};

/**
 * A READING ON THE EDITOR'S PAGE, drawn as the member's card draws it for a
 * participant with nothing ticked (`SourceCard`, in the member page's own
 * classes): its tick, the words before its title, its title as its link, its
 * kind and its time, who made it and when, its note and what a notebook
 * needs. Its time is the one the Save will write from its minutes, so it
 * follows the minutes as they are typed. Everything about it is set in its
 * panel (`panels/reading.tsx`); nothing on the card can be focused, ticked
 * or opened, and nothing in it can send anything.
 */
export default function ReadingKind({ block, ctx }: KindProps<SourceBlock>) {
  // The link typed in the panel, drawn only under the scheme the code writes itself (`openItHref`), never as typed.
  const href = openItHref(block.url);
  const time = timeTextFor(block.minutes, block.time);
  const byLine = [block.by, block.date]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
  const compute = block.compute.trim();
  const ticksLine = block.id === ctx.firstSourceId ? PARTICIPANT_LINES.ticks : null;
  return (
    <div inert className={blockStyles.sources}>
      <ul className={blockStyles.sourceList} role="list">
        <li className={blockStyles.source}>
          <label className={weekly.tickBox}>
            <input type="checkbox" className={weekly.tickInput} checked={false} readOnly aria-label={doneItemWords(block.title)} />
            <span className={weekly.tickMark} aria-hidden="true" />
          </label>
          <div className={blockStyles.sourceBody}>
            <SourceTitle lead={block.lead} title={block.title} href={href} />
            <p className={blockStyles.sourceMeta}>
              <span className={blockStyles.kindPill}>{SOURCE_KIND_LABEL[block.kind]}</span>
              {time && <span className={blockStyles.mono}>{time}</span>}
            </p>
            {byLine && <p className={blockStyles.sourceBy}>{byLine}</p>}
            {block.note.length > 0 && (
              <p className={blockStyles.sourceNote}>
                <Runs runs={block.note} linkClassName={blockStyles.inlineLink} />
              </p>
            )}
            {compute && <p className={blockStyles.sourceNote}>{compute}</p>}
          </div>
        </li>
      </ul>
      {ticksLine && <p className={blockStyles.cardFootLine}>{ticksLine}</p>}
    </div>
  );
}
