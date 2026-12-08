import styles from "./factsLine.module.css";

/**
 * A line of plain facts ("8 weeks · ~5 hrs a week · In person"), set in mono
 * by the page that uses it. Each fact is a list item, and the separator is
 * drawn by the item after it, so a fact that wraps onto a new line starts
 * clean: its separator would sit before the line's left edge, where the box
 * clips it (see the stylesheet).
 */
export default function FactsLine({ facts, className }: { facts: readonly string[]; className?: string }) {
  if (facts.length === 0) return null;
  return (
    <div className={`${styles.clip} ${className ?? ""}`}>
      <ul className={styles.list}>
        {facts.map((fact) => (
          <li key={fact} className={styles.fact}>
            {fact}
          </li>
        ))}
      </ul>
    </div>
  );
}
