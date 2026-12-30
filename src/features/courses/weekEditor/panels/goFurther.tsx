"use client";

import { useId, useState } from "react";
import EditorList from "@/components/ui/EditorList";
import { NearLimit, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { Field, Input } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { placeAfter } from "@/components/ui/editorListOrder";
import { SOURCE_KIND_LABEL, type GoFurtherBlock, type GoFurtherItem, type SourceKind } from "@/lib/courses/weekBlocks/model";
import { safeSourceUrl } from "@/lib/courses/weekBlocks/prose";
import { SOURCE_KIND_ORDER } from "@/lib/courses/weekEdit/pageWords";
import { GO_FURTHER_WORDS } from "@/lib/courses/weekEditor/words/goFurther";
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

/** A new piece: read, with nothing in it yet. */
function newPiece(): GoFurtherItem {
  return { kind: "read", lead: "", title: "", url: "", by: "", date: "", time: "", compute: "", why: [] };
}

/** Where the open piece stands after the list changed: a piece just added, the open piece where it went, or the one before a piece taken out. */
function openAfter(from: readonly number[], open: number | null): number | null {
  if (from.length === 0) return null;
  const added = from.indexOf(-1);
  if (added !== -1) return added;
  const moved = placeAfter(from, open);
  if (moved !== null) return moved;
  return Math.min(Math.max(0, (open ?? 0) - 1), from.length - 1);
}

/**
 * THE PANEL FOR A CHOSEN GO FURTHER: its pieces as the kit's list of things
 * inside a block (`EditorList`), each dragged or moved by its menu into its
 * place, or taken out, and "Add a piece" up to the most the week's reader
 * keeps, the count said once it is near. Pressing a piece opens its
 * settings under the list (the first is open to start): its link first,
 * then the rest of a reading's form with no ticks (what it is, its title,
 * who made it and when, its time as it reads, the line before it, its line
 * on why, and for a notebook what it needs to run). A piece is never counted
 * in anybody's time or progress, so it keeps no minutes. Its heading and
 * opening words are typed on the page.
 */
export default function GoFurtherPanel({ block, setBlock, readOnly, limits }: PanelProps<GoFurtherBlock>) {
  const id = useId();
  // The piece whose settings are open, for this block alone.
  const [opened, setOpened] = useState<{ blockId: string; at: number | null } | null>(null);
  const count = block.items.length;
  const wanted = opened?.blockId === block.id ? opened.at : 0;
  const open = count === 0 || wanted === null ? null : Math.min(wanted, count - 1);
  const linkId = `${id}-link`;
  const setItem = (at: number, item: GoFurtherItem) => setBlock(block.id, { ...block, items: block.items.map((each, place) => (place === at ? item : each)) });
  return (
    <>
      <PanelPart>
        <EditorList<GoFurtherItem>
          id={`editor-go-further-${block.id}`}
          words={GO_FURTHER_WORDS.list}
          items={block.items}
          name={(item, at) => item.title.trim() || GO_FURTHER_WORDS.piece(at + 1)}
          line={(item) => SOURCE_KIND_LABEL[item.kind]}
          onChange={({ items, from }) => {
            setOpened({ blockId: block.id, at: openAfter(from, open) });
            setBlock(block.id, { ...block, items });
          }}
          make={newPiece}
          max={limits.maxGoFurther}
          readOnly={readOnly}
          open={open}
          onOpen={(at) => setOpened({ blockId: block.id, at })}
          afterAdd={() => document.getElementById(linkId)?.focus()}
        />
        {count === 0 && <PanelHint>{GO_FURTHER_WORDS.needsAPiece}</PanelHint>}
      </PanelPart>
      {open !== null && (
        <PanelPart>
          <PieceSettings key={open} id={id} linkId={linkId} item={block.items[open]} set={(item) => setItem(open, item)} readOnly={readOnly} limits={limits} />
        </PanelPart>
      )}
    </>
  );
}

/**
 * A piece's link as "Open it" draws it: only an https address the week's
 * reader keeps (`safeSourceUrl`), and then only under the scheme written
 * here, from the parsed address's host and the rest; null draws no "Open it".
 */
function openItHref(typed: string): string | null {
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

/** The open piece's settings: its link first, then the rest of a reading's form, with no ticks and no minutes. */
function PieceSettings({
  id,
  linkId,
  item,
  set,
  readOnly,
  limits,
}: {
  id: string;
  linkId: string;
  item: GoFurtherItem;
  set: (item: GoFurtherItem) => void;
  readOnly: boolean;
  limits: PanelProps["limits"];
}) {
  const change = (next: Partial<GoFurtherItem>) => set({ ...item, ...next });
  const typed = item.url.trim();
  // Said, never cut short or quietly dropped: the week's reader keeps only an https address, and none too long.
  // An address too long is told that alone (the reader refuses it for its length, whatever it starts with).
  const tooLong = item.url.length > limits.linkUrl;
  const refused = !tooLong && typed !== "" && safeSourceUrl(typed) === null;
  const href = openItHref(item.url);
  return (
    <div className={styles.fields}>
      <Field id={linkId} label={GO_FURTHER_WORDS.link}>
        <Input id={linkId} type="url" inputMode="url" value={item.url} readOnly={readOnly} onChange={(event) => change({ url: event.target.value })} />
        {refused && <NearLimit words={GO_FURTHER_WORDS.linkRefused} />}
        {tooLong && <NearLimit words={READING_WORDS.linkTooLong(limits.linkUrl)} />}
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
      <PanelHint>{GO_FURTHER_WORDS.restIsAReading}</PanelHint>
      <Field id={`${id}-kind`} label={READING_WORDS.whatItIs}>
        <Select
          id={`${id}-kind`}
          value={item.kind}
          disabled={readOnly}
          onChange={(event) => {
            const kind = event.target.value as SourceKind;
            // Only a notebook keeps what it needs to run, as the week's reader keeps it.
            change({ kind, compute: kind === "notebook" ? item.compute : "" });
          }}
        >
          {SOURCE_KIND_ORDER.map((kind) => (
            <option key={kind} value={kind}>
              {SOURCE_KIND_LABEL[kind]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${id}-title`} label={READING_WORDS.title}>
        <Input id={`${id}-title`} value={item.title} maxLength={limits.sourceTitle} readOnly={readOnly} onChange={(event) => change({ title: event.target.value })} />
      </Field>
      <div className={styles.pair}>
        <Field id={`${id}-by`} label={READING_WORDS.by} hint={READING_WORDS.byHint}>
          <Input id={`${id}-by`} value={item.by} maxLength={limits.sourceBy} readOnly={readOnly} onChange={(event) => change({ by: event.target.value })} />
        </Field>
        <Field id={`${id}-date`} label={READING_WORDS.date}>
          <Input id={`${id}-date`} value={item.date} maxLength={limits.sourceDate} readOnly={readOnly} onChange={(event) => change({ date: event.target.value })} />
        </Field>
      </div>
      <Field id={`${id}-time`} label={GO_FURTHER_WORDS.time} hint={READING_WORDS.byHint}>
        <Input
          id={`${id}-time`}
          value={item.time}
          maxLength={limits.sourceTime}
          placeholder={GO_FURTHER_WORDS.timePlaceholder}
          readOnly={readOnly}
          onChange={(event) => change({ time: event.target.value })}
        />
      </Field>
      <Field id={`${id}-lead`} label={READING_WORDS.lead}>
        <Input
          id={`${id}-lead`}
          value={item.lead}
          maxLength={limits.sourceLead}
          placeholder={READING_WORDS.leadPlaceholder}
          readOnly={readOnly}
          onChange={(event) => change({ lead: event.target.value })}
        />
      </Field>
      <div className={styles.note}>
        <span className={styles.label}>{GO_FURTHER_WORDS.why}</span>
        <ProseSlot line value={item.why} onChange={(why) => change({ why })} label={GO_FURTHER_WORDS.why} max={limits.inlineChars} readOnly={readOnly} />
      </div>
      {item.kind === "notebook" && (
        <Field id={`${id}-compute`} label={READING_WORDS.compute}>
          <Input id={`${id}-compute`} value={item.compute} maxLength={limits.sourceCompute} readOnly={readOnly} onChange={(event) => change({ compute: event.target.value })} />
        </Field>
      )}
    </div>
  );
}
