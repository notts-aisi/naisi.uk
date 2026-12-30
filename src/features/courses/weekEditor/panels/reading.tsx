"use client";

import { useId, useState } from "react";
import { ChoiceOfFew, FieldWithWord, NearLimit, PanelHint, PanelPart } from "@/components/ui/EditorParts";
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
import { MINUTES_WORDS, READING_WORDS } from "@/lib/courses/weekEditor/words/reading";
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
 * its title, and for a notebook alone what it needs to run. The note under
 * it (one line with marks) is drawn here through the words slot, and can be
 * typed once that slot can be.
 *
 * A LINK CHANGED. The form asks whether it is the same reading at a new
 * address; the answer goes with the Save as its `readings`, and only an
 * answer somebody chose is sent. On a reading people had ticked when the page
 * opened, the new link is held here, not kept, until one is chosen. On one
 * nobody had ticked, the new link is kept and choosing is optional: with no
 * answer, the Save decides when it is pressed, keeping it as the same reading
 * when nobody has ticked, rated or written a note on it by then, and
 * otherwise saving nothing and asking, in its own words, for the answer here.
 * The same reading keeps every tick; a different one is a new reading, and
 * the Save asks before it takes the old one out (its ticks are kept, and no
 * longer shown).
 *
 * A link longer than a reading keeps is said, never cut short.
 */
export default function ReadingPanel({ block, stored, setBlock, readOnly, counts, readings, chooseReading, limits }: PanelProps<SourceBlock>) {
  const id = useId();
  // A new link held until it is said which reading it is; it belongs to one reading, so another one chosen drops it.
  const [pending, setPending] = useState<{ blockId: string; url: string } | null>(null);
  const held = pending?.blockId === block.id ? pending.url : null;
  const before = storedSourceOf(stored, block.id);
  const shownUrl = held ?? block.url;
  const choice = readings[block.id] ?? null;
  const asking = before !== null && linkDiffers(before.url, shownUrl);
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
          <Input id={`${id}-link`} type="url" inputMode="url" value={shownUrl} readOnly={readOnly} onChange={(event) => typeLink(event.target.value)} />
          {shownUrl.length > limits.linkUrl && <NearLimit words={READING_WORDS.linkTooLong(limits.linkUrl)} />}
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
            <PanelHint>{counts.ticks > 0 ? READING_WORDS.asked : READING_WORDS.askedNobody}</PanelHint>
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
        <MinutesField
          id={`${id}-minutes`}
          blockId={block.id}
          label={READING_WORDS.minutes}
          word={READING_WORDS.min}
          minutes={block.minutes}
          max={limits.maxBlockMinutes}
          readOnly={readOnly}
          onMinutes={(minutes) => setBlock(block.id, withMinutes(block, minutes))}
        />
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

/**
 * A BLOCK'S MINUTES, as a reading's and a reflection's panels draw them: a
 * whole number up to the most a block keeps, or nothing (the block then keeps
 * no `minutes` key at all). Anything else typed (a word, a point, more than
 * the most) is not taken: the field keeps what it had and says why, so
 * nothing typed is ever read as another number.
 */
export function MinutesField({
  id,
  blockId,
  label,
  word,
  minutes,
  max,
  readOnly,
  onMinutes,
}: {
  id: string;
  /** The block the field sets: what it said about the last typing belongs to that block alone. */
  blockId: string;
  label: string;
  word: string;
  minutes: number | undefined;
  max: number;
  readOnly: boolean;
  onMinutes: (minutes: number | null) => void;
}) {
  const [refusedFor, setRefusedFor] = useState<string | null>(null);
  return (
    <FieldWithWord id={id} label={label} word={word} hint={refusedFor === blockId ? MINUTES_WORDS.refused(max) : null}>
      <Input
        id={id}
        className={styles.minutes}
        inputMode="numeric"
        value={minutesShown(minutes)}
        readOnly={readOnly}
        onChange={(event) => {
          const typed = minutesTyped(event.target.value, max);
          if (typed === "refused") {
            setRefusedFor(blockId);
            return;
          }
          setRefusedFor(null);
          onMinutes(typed.minutes);
        }}
      />
    </FieldWithWord>
  );
}
