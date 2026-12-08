import type { PublicIntake } from "@/lib/applications/intakes/public";
import IntakeCard from "./IntakeCard";
import { inCardOrder } from "./intakeWords";
import styles from "./intakeCard.module.css";

/** The course cards of a term, invitation-only ones last. */
export default function IntakeCards({ intakes }: { intakes: readonly PublicIntake[] }) {
  return (
    <ul className={styles.grid}>
      {inCardOrder(intakes).map((intake) => (
        <li key={`${intake.termId}-${intake.intakeId}`} className={styles.item}>
          <IntakeCard intake={intake} />
        </li>
      ))}
    </ul>
  );
}
