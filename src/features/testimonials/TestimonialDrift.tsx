"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { PublicTestimonialLink } from "@/lib/testimonials/project";
import { OPENS_IN_NEW_TAB, PUBLIC_ROW_LABEL } from "@/lib/testimonials/words";
import styles from "./TestimonialDrift.module.css";

/**
 * What a card needs, field by field. Never a stored document: everything
 * passed to a client component rendered by a public page is written into the
 * page's HTML.
 */
export type DriftItem = {
  quote: string;
  who: string;
  meta: string;
  links: PublicTestimonialLink[];
};

type Props = { items: readonly DriftItem[] };

/** Enough cards in each half of the loop to be wider than any screen. */
const MIN_PER_HALF = 6;
/** Seconds each card takes to cross. */
const SECONDS_PER_CARD = 7;

/**
 * "From past fellows": cards drift slowly along one row and loop.
 *
 * The motion is a CSS animation of one track holding two equal halves, moved
 * by half its width. The first half starts with the real cards; everything
 * after them is a copy that a seamless loop needs, and is hidden from the
 * accessibility tree and made inert, so a screen reader reads each testimonial
 * once, in order, and Tab never lands on a copy.
 *
 * It pauses on hover and while anything inside has focus. Under
 * `prefers-reduced-motion` nothing moves: the copies are not drawn and the row
 * is a scrollable list. On a touch screen it drifts, stops at the first touch
 * and can then be swiped: the position it had reached becomes the scroll
 * position, so the row does not jump.
 *
 * A quote is text, never HTML. With nothing to show, nothing is drawn.
 */
export default function TestimonialDrift({ items }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const resumeAt = useRef(0);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    if (stopped && viewport.current) viewport.current.scrollLeft = resumeAt.current;
  }, [stopped]);

  if (items.length === 0) return null;

  const copiesPerHalf = Math.max(1, Math.ceil(MIN_PER_HALF / items.length));
  const half = Array.from({ length: copiesPerHalf * items.length }, (_, i) => items[i % items.length]);
  const style = { "--drift-seconds": `${half.length * SECONDS_PER_CARD}s` } as CSSProperties;

  /** The first touch hands the drift over to the finger. */
  function onTouchStart() {
    if (stopped || !track.current) return;
    const transform = window.getComputedStyle(track.current).transform;
    const shift = transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m41 : 0;
    resumeAt.current = Math.max(0, -shift);
    setStopped(true);
  }

  return (
    <div
      ref={viewport}
      className={`${styles.viewport} ${stopped ? styles.stopped : ""}`}
      role="region"
      aria-label={PUBLIC_ROW_LABEL}
      onTouchStart={onTouchStart}
    >
      <ul ref={track} className={styles.track} style={style}>
        {items.map((item, index) => (
          <li key={`real-${index}`} className={styles.card} tabIndex={0}>
            <Card item={item} />
          </li>
        ))}
        {half.slice(items.length).map((item, index) => (
          <li key={`fill-${index}`} className={`${styles.card} ${styles.copy}`} aria-hidden="true" inert>
            <Card item={item} />
          </li>
        ))}
        {half.map((item, index) => (
          <li key={`loop-${index}`} className={`${styles.card} ${styles.copy}`} aria-hidden="true" inert>
            <Card item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ item }: { item: DriftItem }) {
  return (
    <figure className={styles.figure}>
      <blockquote className={styles.quote}>“{item.quote}”</blockquote>
      <figcaption className={styles.caption}>
        <span className={styles.who}>{item.who}</span>
        <span className={styles.meta}>{item.meta}</span>
        {item.links.map((link) => (
          <a key={link.href} className={styles.link} href={link.href} target="_blank" rel="noopener noreferrer nofollow">
            {link.label}
            <span className={styles.visuallyHidden}> {OPENS_IN_NEW_TAB}</span>
          </a>
        ))}
      </figcaption>
    </figure>
  );
}
