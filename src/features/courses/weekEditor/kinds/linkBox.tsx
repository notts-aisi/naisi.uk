"use client";

import hand from "@/features/courses/weekBlocks/handIn.module.css";
import { PASTE_A_LINK, driveOnlyHintWords } from "@/lib/courses/handIns/words";
import type { LinkBoxBlock } from "@/lib/courses/weekBlocks/model";
import { LINK_BOX_WORDS } from "@/lib/courses/weekEditor/words/linkBox";
import LineSlot from "../LineSlot";
import { PARTICIPANT_LINES } from "./participant";
import type { KindFields, KindProps } from "./types";

/** Where each of a link box's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<LinkBoxBlock> = {
  label: { place: "page", why: "typed in place where a participant reads it, over the box" },
  hint: { place: "page", why: "the line under the label, typed in place where a participant reads it" },
  driveOnly: { place: "panel", why: "the switch “Google Drive or Docs only” in the panel; shown on the page under the box while it is on" },
  minutes: { place: "panel", why: "a whole number in the panel, or none (null)" },
  countsForCertificate: { place: "not settable yet", why: "whether it counts towards the course’s certificate: no switch sets it yet, so it is never stored and nothing reads as counting" },
};

/**
 * A LINK BOX ON THE EDITOR'S PAGE, drawn as the member's card draws it for a
 * participant who has left nothing (`LinkBoxCard`, in the member page's own
 * classes): its label and the line under it, each typed in place where the
 * participant reads them, then the box ("Paste a link"), the line about
 * Google Drive or Docs while only those are taken, and who reads it, drawn
 * and inert: nothing in it can be typed or sent. Its minutes and whether
 * only Google Drive or Docs is taken are set in its panel
 * (`panels/linkBox.tsx`).
 */
export default function LinkBoxKind({ block, ctx }: KindProps<LinkBoxBlock>) {
  return (
    <div className={hand.card}>
      <div className={hand.field}>
        <LineSlot
          value={block.label}
          onChange={(label) => ctx.setBlock(block.id, { ...block, label })}
          label={LINK_BOX_WORDS.labelLabel}
          max={ctx.limits.linkBoxLabel}
          readOnly={ctx.readOnly}
          placeholder={LINK_BOX_WORDS.labelPlaceholder}
          className={hand.label}
        />
        <LineSlot
          value={block.hint}
          onChange={(hint) => ctx.setBlock(block.id, { ...block, hint })}
          label={LINK_BOX_WORDS.hintLabel}
          max={ctx.limits.linkBoxHint}
          readOnly={ctx.readOnly}
          placeholder={LINK_BOX_WORDS.hintPlaceholder}
          className={hand.hint}
        />
        <div inert>
          <input className={hand.input} type="url" placeholder={PASTE_A_LINK} value="" readOnly aria-label={block.label} />
          <div>{block.driveOnly && <p className={hand.hint}>{driveOnlyHintWords(PARTICIPANT_LINES.handIn.openFor)}</p>}</div>
          <p className={hand.caption}>{PARTICIPANT_LINES.handIn.readers}</p>
        </div>
      </div>
    </div>
  );
}
