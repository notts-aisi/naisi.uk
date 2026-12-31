import Link from "next/link";
import { OPEN_THE_GUIDE, TRAINING } from "@/lib/courses/facilitatorAsks/words";
import type { NoGroupYetCard } from "@/lib/courses/facilitating/noGroupCard";
import { GROUP_ONCE_WE_HAVE_TIMES, TELL_US_FOR_A_GROUP, TELL_US_WHEN } from "@/lib/courses/facilitating/words";
import { ArrowRight } from "./icons";
import styles from "./home.module.css";

/**
 * A FACILITATOR WITH NO GROUP YET, ON HOME: one card for each run they
 * facilitate with no group on it (a standing), worded on the server
 * (`src/lib/courses/facilitating/noGroupCards.ts`) and drawn on the server in
 * the page's fragment under the greeting (`invite`), which every form of Home
 * draws. The facilitator's own Home (`./HomeFacilitator.tsx`) is the one a
 * group gives; this is the one card a run gives before any group does.
 *
 * Each card: the course's name; while Availability needed, "Tell us when
 * you’re free and which campuses you can get to, so we can give you a
 * group." with the way to their own page for when they are free; once it is
 * given, "We’ll give you a group once we have the groups’ times, and tell you
 * its day, time and campus then."; then "Open the facilitator guide", and the
 * run's training while it is set. Nothing about anybody in a group: they have
 * none.
 */
export default function HomeNoGroupYet({ cards }: { cards: readonly NoGroupYetCard[] }) {
  if (cards.length === 0) return null;
  return (
    <>
      {cards.map((card, index) => (
        <section key={card.runId} className={styles.card} aria-labelledby={`home-no-group-${index}`}>
          <h2 id={`home-no-group-${index}`} className={styles.cardTitle}>
            {card.courseName}
          </h2>
          <p className={styles.small}>{card.needed ? TELL_US_FOR_A_GROUP : GROUP_ONCE_WE_HAVE_TIMES}</p>
          {card.needed && card.freeHref ? (
            <div>
              <Link href={card.freeHref} className={styles.primary}>
                {TELL_US_WHEN}
              </Link>
            </div>
          ) : null}
          <div>
            <Link href={card.guideHref} className={styles.textLink}>
              {OPEN_THE_GUIDE}
              <ArrowRight />
            </Link>
          </div>
          {card.training ? (
            <div className={styles.weekBlock}>
              <h3 className={styles.weekBlockTitle}>{TRAINING}</h3>
              <p className={styles.small}>{card.training.line}</p>
              <p className={styles.small}>{card.training.text}</p>
            </div>
          ) : null}
        </section>
      ))}
    </>
  );
}
