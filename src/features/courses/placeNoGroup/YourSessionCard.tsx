import Card from "@/components/ui/Card";
import { YOUR_SESSION } from "@/lib/courses/placeNoGroup/words";
import styles from "./YourSessionCard.module.css";

/**
 * "YOUR SESSION" FOR SOMEBODY WITH A PLACE AND NO GROUP YET: where the
 * session card goes, on the course's home and on the right of a week's page.
 * Its heading and the one sentence the overview worded for them
 * (`yourSessionLine`, handed in as `line`), and nothing else: no day, time,
 * room, group or name.
 */
export default function YourSessionCard({ line, className }: { line: string; className?: string }) {
  return (
    <Card as="section" padding="md" className={[styles.card, className ?? ""].filter(Boolean).join(" ")}>
      <h2 className={styles.title}>{YOUR_SESSION}</h2>
      <p className={styles.line}>{line}</p>
    </Card>
  );
}
