import { Children, type HTMLAttributes, type ReactNode } from "react";
import styles from "./Chip.module.css";

/**
 * `neutral` is the plain pill. `outline` is a dashed mark that sits beside a
 * status ("added by hand") and is not a status itself.
 */
export type ChipTone = "neutral" | "accent" | "success" | "danger" | "warning" | "live" | "outline";
export type ChipSize = "sm" | "md";

type Props = HTMLAttributes<HTMLSpanElement> & {
  tone?: ChipTone;
  size?: ChipSize;
  /** A small dot before the word, for a state that is live or needs doing. */
  dot?: boolean;
  /**
   * A small icon before the words (a lock, a tick). Decoration only: it is
   * hidden from assistive technology, because the words carry the meaning.
   */
  icon?: ReactNode;
  /** A number after the words ("Review 9"). Nought is drawn; leave it out to draw none. */
  count?: number | null;
  children: ReactNode;
  /**
   * The full words on hover. Defaults to the label itself when the label is
   * plain text, so a label cut short by the pill's width can always be read
   * in full; pass your own when the label is not plain text.
   */
  title?: string;
};

/**
 * THE PILL: one component for every pill on the site. `Badge` is a thin
 * alias of it.
 *
 * How it draws:
 * - One line, always. The label never wraps: past the pill's widest (14rem,
 *   or the box it sits in, whichever is smaller) it ends in an ellipsis. The
 *   ellipsis is drawn by CSS, so every word is still in the page for
 *   assistive technology, in `title` on hover, and in full when a pill that
 *   takes focus (an interactive one, given `tabIndex`) is focused.
 * - Tones: `neutral` (plain), `accent`, `success`, `warning`, `danger`,
 *   `live` for something happening now, and `outline` for a dashed mark
 *   beside a status. Every tone is drawn from `src/theme/tokens.css`.
 * - `size="md"` (24px, what Badge draws) for a row's status; `size="sm"`
 *   (20px) for dense rows where a pill is a marker, not a heading.
 *
 * How to use it (rules the component cannot check for you):
 * - One or two words. Anything longer is text beside the pill, or a line
 *   under it.
 * - Never the only copy of a name. A pill may hold a group's or a course's
 *   name, but the name is also written out in the row, or on the page the
 *   row opens: a phone has no hover, so a name cut short must be readable
 *   one tap away.
 * - Never colour alone. The tone repeats what the words say; cover the
 *   colours and every pill still reads the same.
 * - Two roles are two pills, never one pill holding both.
 *
 * Pills that are themselves interactive pass `data-interactive="true"` for
 * the hover ring, and `tabIndex={0}` if they take focus.
 */
export default function Chip({
  tone = "neutral",
  size = "md",
  dot = false,
  icon,
  count,
  className,
  children,
  title,
  ...rest
}: Props) {
  const cls = [styles.chip, styles[size], styles[tone], className ?? ""]
    .filter(Boolean)
    .join(" ");
  const fullWords = title ?? plainText(children);
  return (
    <span className={cls} title={fullWords || undefined} {...rest}>
      {dot && <span className={styles.dot} aria-hidden="true" />}
      {icon != null && icon !== false && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.label}>{children}</span>
      {typeof count === "number" && Number.isFinite(count) && <span className={styles.count}>{count}</span>}
    </span>
  );
}

/**
 * The label as plain words, when it is plain words: a string, a number, or a
 * list of them (JSX writes `{n} people` as two children). Anything else (an
 * element) has no plain words to offer and returns null.
 */
export function plainText(children: ReactNode): string | null {
  const parts: string[] = [];
  let plain = true;
  Children.forEach(children, (child) => {
    if (typeof child === "string" || typeof child === "number") parts.push(String(child));
    else if (child !== null && child !== undefined && typeof child !== "boolean") plain = false;
  });
  if (!plain) return null;
  const words = parts.join("").replace(/\s+/g, " ").trim();
  return words || null;
}
