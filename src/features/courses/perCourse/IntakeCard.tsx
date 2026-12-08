import Link from "next/link";
import ProgrammeMark from "@/components/ProgrammeMark";
import Chip from "@/components/ui/Chip";
import Arrow from "@/features/programmes/Arrow";
import type { PublicIntake } from "@/lib/applications/intakes/public";
import { coursePath, cueOf, factsOf, kindWord, stateLineOf } from "./intakeWords";
import styles from "./intakeCard.module.css";

/**
 * ONE COURSE ON A LIST: its crest, kind, name, plain facts, a line of pitch
 * and where applications are. THE WHOLE CARD IS ONE LINK to the course's own
 * page. Its accessible name is the course's name and the visible cue ("Read
 * more and apply"), and where applications are is its description, so a
 * screen reader hears each card once and not as a pile of separate links.
 *
 * Drawn on `/courses` and in the home page's "This term", both from the
 * public reader's fields. A Server Component.
 */

export default function IntakeCard({ intake }: { intake: PublicIntake }) {
  const shownCrest = intake.crest;
  const state = stateLineOf(intake);
  const facts = factsOf(intake);
  const id = `intake-${intake.termId}-${intake.intakeId}`;
  return (
    <Link
      href={coursePath(intake.courseId)}
      className={styles.card}
      aria-labelledby={`${id}-name ${id}-cue`}
      aria-describedby={`${id}-state`}
    >
      <div className={styles.head}>
        <ProgrammeMark shown={shownCrest} size={48} />
        <div className={styles.titles}>
          <p className={`meta ${styles.kind}`}>{kindWord(intake.kind)}</p>
          <h3 id={`${id}-name`} className={styles.name}>
            {intake.name}
          </h3>
        </div>
      </div>
      {facts.length > 0 ? <p className={`meta ${styles.facts}`}>{facts.join(" · ")}</p> : null}
      {intake.pitch ? <p className={styles.pitch}>{intake.pitch}</p> : null}
      <div className={styles.foot}>
        <Chip tone={state.tone} dot={state.dot} id={`${id}-state`}>
          {state.label}
        </Chip>
        <span id={`${id}-cue`} className={styles.cue}>
          {cueOf(intake.stage)}
          <Arrow />
        </span>
      </div>
    </Link>
  );
}
