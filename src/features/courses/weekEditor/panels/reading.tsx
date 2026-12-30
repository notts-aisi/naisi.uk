"use client";

import { useId, useState } from "react";
import { ChoiceOfFew, FieldWithWord, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { Field, Input } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { SOURCE_KIND_LABEL, type SourceBlock, type SourceKind } from "@/lib/courses/weekBlocks/model";
import { safeSourceUrl } from "@/lib/courses/weekBlocks/prose";
import type { ReadingChoice } from "@/lib/courses/weekEdit/model";
import { SOURCE_KIND_ORDER } from "@/lib/courses/weekEdit/pageWords";
import {
  linkDiffers,
  minutesShown,
  minutesTyped,
  readingLinkStep,
  storedSourceOf,
  withMinutes,
  withSourceKind,
} from "@/lib/courses/weekEditor/sectionsAndReadings";
import { READING_WORDS } from "@/lib/courses/weekEditor/words/reading";
import ProseSlot from "../ProseSlot";
import styles from "./forms.module.css";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN READING: each fact in its own box, in the order the
 * card reads them. What it is (the kit's menu: seven kinds), its title, its
 * link (with "Open it" to check it), who made it and when, its minutes (its
 * time in words is the server's, written from them at Save), the line before
 * its title, the note under it (one line with marks), and for a notebook
 * alone what it needs to run.
 *
 * A LINK CHANGED. On a reading nobody has ticked, the new link is kept as the
 * same reading at a new address without asking: nobody's ticks hang on it.
 * Once people have ticked it, the form asks which it is, and the new link is
 * held here, not kept, until one is chosen: the same reading keeps every
 * tick; a different one is a new reading, and the Save asks before it takes
 * the old one out (its ticks are kept, and no longer shown). The answer goes
 * with the Save as its `readings`.
 */
export default function ReadingPanel({ block, stored, setBlock, readOnly, counts, readings, chooseReading, limits }: PanelProps<SourceBlock>) {
  const id = useId();
  // A new link held until it is said which reading it is; it belongs to one reading, so another one chosen drops it.
  const [pending, setPending] = useState<{ blockId: string; url: string } | null>(null);
  const held = pending?.blockId === block.id ? pending.url : null;
  const before = storedSourceOf(stored, block.id);
  const shownUrl = held ?? block.url;
  const choice = readings[block.id] ?? null;
  const asking = before !== null && counts.ticks > 0 && linkDiffers(before.url, shownUrl);
  const href = safeSourceUrl(shownUrl.trim());
  const set = (next: Partial<SourceBlock>) => setBlock(block.id, { ...block, ...next });

  const typeLink = (typed: string) => {
    const step = readingLinkStep(before?.url ?? null, typed, counts.ticks, choice);
    if (step.kind === "ask") {
      setPending({ blockId: block.id, url: step.pending });
      return;
    }
    setPending(null);
    set({ url: step.url });
    if (step.changesChoice) chooseReading(block.id, step.reading);
  };
  const answer = (said: ReadingChoice | "") => {
    if (said === "") return;
    if (held !== null) set({ url: held });
    setPending(null);
    chooseReading(block.id, said);
  };

  return (
    <PanelPart>
      <div className={styles.fields}>
        <Field id={`${id}-kind`} label={READING_WORDS.whatItIs}>
          <Select id={`${id}-kind`} value={block.kind} disabled={readOnly} onChange={(event) => setBlock(block.id, withSourceKind(block, event.target.value as SourceKind))}>
            {SOURCE_KIND_ORDER.map((kind) => (
              <option key={kind} value={kind}>
                {SOURCE_KIND_LABEL[kind]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-title`} label={READING_WORDS.title}>
          <Input id={`${id}-title`} value={block.title} maxLength={limits.sourceTitle} readOnly={readOnly} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field id={`${id}-link`} label={READING_WORDS.link}>
          <Input id={`${id}-link`} type="url" inputMode="url" value={shownUrl} maxLength={limits.linkUrl} readOnly={readOnly} onChange={(event) => typeLink(event.target.value)} />
          <div className={styles.linkFoot}>
            <p className={styles.hint}>{READING_WORDS.opensInNewTab}</p>
            {href && (
              <a className={styles.openIt} href={href} target="_blank" rel="noopener noreferrer">
                {READING_WORDS.openIt}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
              </a>
            )}
          </div>
        </Field>
        {asking && (
          <div className={styles.question}>
            <ChoiceOfFew<ReadingChoice | "">
              label={READING_WORDS.sameQuestion}
              options={[
                { value: "same", label: READING_WORDS.same, line: READING_WORDS.sameLine },
                { value: "different", label: READING_WORDS.different, line: READING_WORDS.differentLine },
              ]}
              value={held !== null ? "" : (choice ?? "")}
              onChange={answer}
              stacked
              disabled={readOnly}
            />
            <PanelHint>{READING_WORDS.asked}</PanelHint>
          </div>
        )}
        <div className={styles.pair}>
          <Field id={`${id}-by`} label={READING_WORDS.by} hint={READING_WORDS.byHint}>
            <Input id={`${id}-by`} value={block.by} maxLength={limits.sourceBy} readOnly={readOnly} onChange={(event) => set({ by: event.target.value })} />
          </Field>
          <Field id={`${id}-date`} label={READING_WORDS.date}>
            <Input id={`${id}-date`} value={block.date} maxLength={limits.sourceDate} readOnly={readOnly} onChange={(event) => set({ date: event.target.value })} />
          </Field>
        </div>
        <FieldWithWord id={`${id}-minutes`} label={READING_WORDS.minutes} word={READING_WORDS.min}>
          <Input
            id={`${id}-minutes`}
            className={styles.minutes}
            inputMode="numeric"
            value={minutesShown(block.minutes)}
            readOnly={readOnly}
            onChange={(event) => setBlock(block.id, withMinutes(block, minutesTyped(event.target.value, limits.maxBlockMinutes)))}
          />
        </FieldWithWord>
        <Field id={`${id}-lead`} label={READING_WORDS.lead}>
          <Input
            id={`${id}-lead`}
            value={block.lead}
            maxLength={limits.sourceLead}
            placeholder={READING_WORDS.leadPlaceholder}
            readOnly={readOnly}
            onChange={(event) => set({ lead: event.target.value })}
          />
        </Field>
        <div className={styles.note}>
          <span className={styles.label}>{READING_WORDS.note}</span>
          <ProseSlot line value={block.note} onChange={(note) => set({ note })} label={READING_WORDS.note} max={limits.inlineChars} readOnly={readOnly} />
        </div>
        {block.kind === "notebook" && (
          <Field id={`${id}-compute`} label={READING_WORDS.compute}>
            <Input id={`${id}-compute`} value={block.compute} maxLength={limits.sourceCompute} readOnly={readOnly} onChange={(event) => set({ compute: event.target.value })} />
          </Field>
        )}
      </div>
    </PanelPart>
  );
}
