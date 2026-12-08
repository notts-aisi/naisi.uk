"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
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

/** Seconds each card takes to cross. */
const SECONDS_PER_CARD = 7;

/**
 * "From past fellows": cards drift slowly along one row and loop.
 *
 * A row whose cards fit in the viewport is drawn once, still, at the content column's left edge: no
 * copies and no animation. Only a row that overflows loops. Then the track
 * holds two equal halves and a CSS animation moves it by exactly half its
 * width; every card carries the gap after it, so half the track is exactly the
 * first half's cards and gaps and the wrap is seamless. The first half starts
 * with the real cards and is topped up with copies until it is wider than
 * twice the viewport and one card, so the row never shows empty space. The
 * copies are hidden from the accessibility tree and made inert, so a screen
 * reader reads each testimonial once, in order, and Tab never lands on one.
 *
 * It pauses on hover and while anything inside has focus. While it drifts the
 * viewport does not scroll sideways; when focus leaves, the scroll position
 * goes back to the start before the drift resumes. Under
 * `prefers-reduced-motion` nothing moves: the copies are not drawn and the row
 * is a scrollable list. On a touch screen it drifts, stops at the first touch
 * and can then be swiped: the position it had reached becomes the scroll
 * position (set before paint), so the row does not jump.
 *
 * A quote is text, never HTML. With nothing to show, nothing is drawn.
 */
export default function TestimonialDrift({ items }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const resumeAt = useRef(0);
  const [stopped, setStopped] = useState(false);
  /** Copies of the set in each half of the loop; 0 = the real cards fit, so nothing loops. */
  const [copies, setCopies] = useState(0);

  const measure = useCallback(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return;
    const real = tr.querySelectorAll<HTMLElement>("[data-real]");
    if (real.length === 0) return;
    const first = real[0];
    const last = real[real.length - 1];
    const gap = parseFloat(window.getComputedStyle(first).marginInlineEnd) || 0;
    const setWidth = last.offsetLeft - first.offsetLeft + last.offsetWidth + gap;
    // Fit is decided against the content column, whichever state the row is in, so it cannot flip back and forth.
    const column = probe.current ? parseFloat(window.getComputedStyle(probe.current).paddingLeft) || 0 : 0;
    const room = vp.clientWidth - 2 * column;
    if (setWidth - gap <= room) {
      setCopies(0);
      return;
    }
    setCopies(Math.max(1, Math.ceil((2 * vp.clientWidth + first.offsetWidth) / setWidth)));
  }, []);

  useLayoutEffect(() => {
    measure();
    const vp = viewport.current;
    if (!vp || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(vp);
    return () => observer.disconnect();
  }, [measure, items]);

  // Hand the position the drift had reached to the scroll, before paint.
  useLayoutEffect(() => {
    if (stopped && viewport.current) viewport.current.scrollLeft = resumeAt.current;
  }, [stopped]);

  if (items.length === 0) return null;

  const drifting = copies > 0;
  const perHalf = copies * items.length;
  const style = { "--drift-seconds": `${Math.max(perHalf, 1) * SECONDS_PER_CARD}s` } as CSSProperties;

  /** The first touch hands the drift over to the finger. */
  function onTouchStart() {
    if (stopped || !drifting || !track.current) return;
    const transform = window.getComputedStyle(track.current).transform;
    const shift = transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m41 : 0;
    resumeAt.current = Math.max(0, -shift);
    setStopped(true);
  }

  /** Focus leaving the row sends it back to the start, before the drift resumes. */
  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (stopped || !viewport.current) return;
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    viewport.current.scrollLeft = 0;
  }

  const hidden = (item: DriftItem, key: string) => (
    <li key={key} className={`${styles.card} ${styles.copy}`} aria-hidden="true" inert>
      <Card item={item} />
    </li>
  );

  return (
    <div
      ref={viewport}
      className={`${styles.viewport} ${drifting ? styles.drifting : styles.still} ${stopped ? styles.stopped : ""}`}
      role="region"
      aria-label={PUBLIC_ROW_LABEL}
      onTouchStart={onTouchStart}
      onBlur={onBlur}
    >
      <span ref={probe} className={styles.probe} aria-hidden="true" />
      <ul ref={track} role="list" className={styles.track} style={style}>
        {items.map((item, index) => (
          <li key={`real-${index}`} className={styles.card} tabIndex={0} data-real="">
            <Card item={item} />
          </li>
        ))}
        {drifting &&
          Array.from({ length: perHalf - items.length }, (_, i) => hidden(items[i % items.length], `fill-${i}`))}
        {drifting && Array.from({ length: perHalf }, (_, i) => hidden(items[i % items.length], `loop-${i}`))}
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
