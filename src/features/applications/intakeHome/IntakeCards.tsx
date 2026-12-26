import Link from "next/link";
import ProgrammeMark from "@/components/ProgrammeMark";
import Card from "@/components/ui/Card";
import kit from "@/features/applications/kit/kit.module.css";
import type { IntakeCardsTerm } from "@/lib/applications/intakes/home/courses";
import styles from "./IntakeCards.module.css";

/**
 * THIS TERM'S INTAKES ON THE COURSES PAGE: a section a term, a card an
 * intake, each with its crest, its name, where it stands in one line, its
 * numbers (three, or two for a course joined by invitation while it is set
 * up), who leads it, and Open. Drawn from what the server worked out
 * (`loadIntakeCards`); a server component.
 */
export default function IntakeCards({ terms }: { terms: IntakeCardsTerm[] }) {
  return (
    <>
      {terms.map((term) => (
        <section key={term.id} className={styles.term} aria-labelledby={`term-${term.id}`}>
          <div className={styles.termHead}>
            <h2 id={`term-${term.id}`} className={styles.termName}>
              {term.label}
            </h2>
            <span className={styles.count}>{term.cards.length === 1 ? "1 intake" : `${term.cards.length} intakes`}</span>
          </div>
          <div className={styles.grid}>
            {term.cards.map((card) => (
              <Card as="section" key={card.intakeId} padding="md" className={styles.card} aria-label={card.name}>
                <div className={styles.cardHead}>
                  <ProgrammeMark shown={card.shownCrest} size={40} />
                  <div className={styles.cardTitle}>
                    <h3 className={styles.name}>{card.name}</h3>
                    {card.line && <p className={styles.line}>{card.line}</p>}
                  </div>
                </div>
                {card.numbers.length > 0 && (
                  <ul className={styles.numbers}>
                    {card.numbers.map((number) => (
                      <li key={number.label} className={styles.number}>
                        <span className={styles.value}>{number.value}</span>
                        <span className={styles.label}>{number.label}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className={styles.foot}>
                  <span className={styles.lead}>{card.lead}</span>
                  <Link href={card.open.href} className={kit.primary} aria-label={`${card.open.label} ${card.name}`}>
                    {card.open.label}
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
