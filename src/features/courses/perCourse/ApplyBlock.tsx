import Link from "next/link";
import Chip from "@/components/ui/Chip";
import shared from "@/features/programmes/programme.module.css";
import { footLabel, type ApplyView } from "./applyState";
import styles from "./apply.module.css";

/**
 * THE APPLY BUTTON, in one component for the top of a course page, its
 * foot and the phone's sticky bar. What it says is `applyView`'s answer
 * (`./applyState.ts`) and nothing is typed here per course. For an intake by
 * invitation there is no button anywhere: "By invitation only" stands in its
 * place.
 *
 * A Server Component: a link and some words, no script.
 */

type Props = {
  view: ApplyView;
  placement: "hero" | "foot" | "bar";
  /** The course's name: beside the button in the bar, and in the closing band's "Apply for …". */
  courseName?: string;
};

export default function ApplyBlock({ view, placement, courseName }: Props) {
  if (view.kind === "invitation") {
    // The bar has nothing to offer for a course nobody applies to.
    if (placement === "bar") return null;
    return (
      <div className={`${styles.apply} ${styles[placement]}`}>
        <Chip size="md" className={styles.invited}>
          {view.label}
        </Chip>
      </div>
    );
  }

  const look = view.look === "primary" ? shared.btnPrimary : shared.btnOutline;

  if (placement === "bar") {
    return (
      <div className={styles.bar}>
        <div className={styles.barWords}>
          {courseName ? <span className={styles.barName}>{courseName}</span> : null}
          <span className={styles.barLine}>{view.line}</span>
        </div>
        <Link href={view.href} className={`${shared.btn} ${view.look === "primary" ? shared.btnPrimary : shared.btnSurface} ${styles.barButton}`}>
          {view.shortLabel}
        </Link>
      </div>
    );
  }

  return (
    <div className={`${styles.apply} ${styles[placement]}`} data-state={view.state}>
      <Link href={view.href} className={`${shared.btn} ${shared.btnLg} ${look} ${styles.button}`}>
        {placement === "foot" && courseName ? footLabel(view, courseName) : view.label}
      </Link>
      <div className={styles.words}>
        <p className={styles.line}>{view.line}</p>
        {view.hearBack ? <p className={styles.line}>{view.hearBack}</p> : null}
        {/* The certificate's rule is said once on the page, here at the top beside the other facts about applying. */}
        {placement === "hero" && view.ruleLine ? <p className={styles.line}>{view.ruleLine}</p> : null}
        {view.note ? <p className={styles.note}>{view.note}</p> : null}
      </div>
    </div>
  );
}
