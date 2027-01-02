import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import type { AskedAgainCardView, VersionShown } from "@/lib/courses/askAgain/card";
import styles from "./AskedAgainCard.module.css";

/**
 * A PIECE OF THE PERSON'S WORK ASKED FOR AGAIN, as its own card: first on the
 * week's page and first among the week's work on the course home, in the
 * state it is in (asked, a new version in, read). Every word and address is
 * built on the server (`src/lib/courses/askAgain/own.ts`) for the person
 * alone; this file lays them out. A link the person handed in is drawn as
 * words, never as a link. Its only presses are links: in a view-as session
 * the card is drawn as it is, and every write behind it is refused by its
 * route.
 */

function Version({ version }: { version: VersionShown }) {
  return (
    <div className={styles.version}>
      <p className={styles.versionHead}>{version.heading}</p>
      {version.when && <p className={styles.versionWhen}>{version.when}</p>}
      {version.text && <p className={styles.versionText}>{version.text}</p>}
      {version.link && <p className={styles.versionLink}>{version.link}</p>}
    </div>
  );
}

export function AskedAgainCard({ card }: { card: AskedAgainCardView }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-label={card.title}>
      <div className={styles.head}>
        <h2 className={styles.title}>{card.title}</h2>
        {card.badge && <Badge tone="warning">{card.badge}</Badge>}
      </div>

      {card.asked && (
        <>
          <p className={styles.line}>{card.asked.line}</p>
          <div className={styles.wanted}>
            <p className={styles.wantedHead}>{card.asked.wantedHeading}</p>
            <p className={styles.wantedText}>{card.asked.wanted}</p>
          </div>
          <p className={styles.byDay}>{card.asked.byDay}</p>
          <Link href={card.asked.write.href} className={styles.primary}>
            {card.asked.write.label}
          </Link>
          {card.asked.reminder && <p className={styles.note}>{card.asked.reminder}</p>}
          {card.asked.earlier && (
            <details className={styles.earlier}>
              <summary className={styles.summary}>
                <span className={styles.versionHead}>{card.asked.earlier.heading}</span>
                {card.asked.earlier.when && <span className={styles.versionWhen}>{card.asked.earlier.when}</span>}
              </summary>
              {card.asked.earlier.text && <p className={styles.versionText}>{card.asked.earlier.text}</p>}
              {card.asked.earlier.link && <p className={styles.versionLink}>{card.asked.earlier.link}</p>}
            </details>
          )}
          <p className={styles.foot}>{card.asked.whoCanSee}</p>
          <p className={styles.foot}>
            {card.asked.notSure.lead}{" "}
            <Link href={card.asked.notSure.href} className={styles.inline}>
              {card.asked.notSure.label}
            </Link>
          </p>
        </>
      )}

      {card.newVersion && (
        <>
          <p className={styles.state}>{card.newVersion.heading}</p>
          <p className={styles.line}>
            {card.newVersion.sent}
            {card.newVersion.change !== null && ` ${card.newVersion.change}`}
          </p>
          <Link href={card.newVersion.open.href} className={styles.inline}>
            {card.newVersion.open.label}
          </Link>
        </>
      )}

      {card.read && (
        <>
          <p className={styles.state}>{card.read.heading}</p>
          <p className={styles.line}>{card.read.line}</p>
          {card.read.feedback && (
            <figure className={styles.feedback}>
              <blockquote className={styles.quote}>{card.read.feedback.text}</blockquote>
              {card.read.feedback.byName && <figcaption className={styles.by}>{card.read.feedback.byName}</figcaption>}
            </figure>
          )}
          {(card.read.both.earlier || card.read.both.latest) && (
            <details className={styles.earlier}>
              <summary className={styles.summary}>
                <span className={styles.inline}>{card.read.both.label}</span>
              </summary>
              {card.read.both.earlier && <Version version={card.read.both.earlier} />}
              {card.read.both.latest && <Version version={card.read.both.latest} />}
            </details>
          )}
        </>
      )}
    </Card>
  );
}

/** Every card the person is owed, in order, or nothing. */
export default function AskedAgainCards({ cards }: { cards: readonly AskedAgainCardView[] }) {
  if (cards.length === 0) return null;
  return (
    <div className={styles.stack}>
      {cards.map((card) => (
        <AskedAgainCard key={`${card.weekNumber}-${card.pieceId}`} card={card} />
      ))}
    </div>
  );
}
