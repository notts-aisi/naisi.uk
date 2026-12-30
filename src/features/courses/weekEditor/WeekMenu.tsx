"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { weekToMarkdown } from "@/lib/courses/weekBlocks/markdownWrite";
import { HISTORY_PAGE } from "@/lib/courses/weekEdit/pageWords";
import { BRING_IN_WORDS } from "@/lib/courses/weekEditor/words/bringIn";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import BringIn from "./BringIn";
import type { ToolProps } from "./tools";
import styles from "./ready.module.css";

/** The week, as the page holds it now, in the shape the paste reads: typed and not yet saved included. */
export function typedMarkdownOf(props: Pick<ToolProps, "data" | "title" | "blocks">): string {
  return weekToMarkdown({ weekNumber: props.data.weekNumber, title: props.title, blocks: props.blocks }, { dayBeforeTime: props.data.dayBeforeTime ?? null });
}

/** The week's History on the Weeks tab: every save of its blocks, compared and restored. */
export function historyHrefOf(data: ToolProps["data"]): string {
  return `${data.weeksHref}/${encodeURIComponent(data.weekId)}/history`;
}

/**
 * THE WEEK'S MENU ("…", in the top bar), three things and nothing else:
 *  - "Copy as Markdown": the week AS THE PAGE HOLDS IT, what is typed and not
 *    saved included, written by the paste's own writer (`weekToMarkdown`)
 *    with the course's day-before time, as the Weeks tab's copy writes it.
 *    Put on the clipboard; nothing is sent.
 *  - "History": the week's History page on the Weeks tab, after the page's
 *    own "Leave without saving?" when anything is unsaved (`leave`).
 *  - "Bring in a document": a whole week written elsewhere, pasted, shown as
 *    what it would make and added to the page only when the person says
 *    (`BringIn.tsx`). Offered only while the page can be typed in.
 */
export default function WeekMenu(props: ToolProps) {
  const { data, unsaved, leave, readOnly } = props;
  const router = useRouter();
  const listId = useId();
  const pressId = useId();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [bringing, setBringing] = useState(false);
  // Bring in a document closed with nothing added: the focus back on the menu's press, once the dialog is off the
  // page (nothing under an open modal can take it). After Add, the first block added is chosen instead.
  const backToPress = useRef(false);
  useEffect(() => {
    if (bringing || !backToPress.current) return;
    backToPress.current = false;
    document.getElementById(pressId)?.focus();
  }, [bringing, pressId]);

  async function copy() {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(typedMarkdownOf(props));
      setSaid(READY_WORDS.copied);
    } catch {
      setSaid(READY_WORDS.notCopied);
    }
  }

  function history() {
    setOpen(false);
    const href = historyHrefOf(data);
    // While anything is unsaved the page's own entry is on the history's top: History takes its place, as Weeks does.
    leave(() => (unsaved ? router.replace(href) : router.push(href)));
  }

  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
  };
  const closeWhenLeft = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next)) setOpen(false);
  };

  return (
    <span className={styles.menu} onKeyDown={closeOnEscape} onBlur={closeWhenLeft}>
      <HydratedUiButton
        id={pressId}
        size="md"
        variant="ghost"
        aria-label={READY_WORDS.menuLabel(data.weekNumber)}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setSaid(null);
          setOpen((now) => !now);
        }}
      >
        …
      </HydratedUiButton>
      {open && (
        <ul id={listId} className={styles.menuList} role="list">
          <li>
            <HydratedUiButton variant="ghost" size="md" className={styles.menuItem} onClick={() => void copy()}>
              {READY_WORDS.copyAsMarkdown}
            </HydratedUiButton>
          </li>
          <li>
            <HydratedUiButton variant="ghost" size="md" className={styles.menuItem} onClick={history}>
              {HISTORY_PAGE.title}
            </HydratedUiButton>
          </li>
          {!readOnly && (
            <li>
              <HydratedUiButton
                variant="ghost"
                size="md"
                className={styles.menuItem}
                onClick={() => {
                  setOpen(false);
                  setBringing(true);
                }}
              >
                {BRING_IN_WORDS.menuItem}
              </HydratedUiButton>
            </li>
          )}
        </ul>
      )}
      <BringIn
        tools={props}
        open={bringing}
        onClosed={(added) => {
          backToPress.current = !added;
          setBringing(false);
        }}
      />
      {said && (
        <span className={styles.menuSaid} role="status">
          {said}
        </span>
      )}
    </span>
  );
}
