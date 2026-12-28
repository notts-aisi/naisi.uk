import Link from "next/link";
import { SEE_IT_AS } from "@/lib/courses/seeItAs/words";
import styles from "./seeAs.module.css";

/**
 * "See it as", on a member's own week page, Start here and the Glossary, for
 * whoever "See it as" admits (an admin, or the run's lead) and never in a
 * view-as session: the same page, drawn for a participant
 * (`/see-as/[runId]/participant/...`), where the bar chooses another reader.
 * The page that draws it decides who gets it; with no address, nothing.
 */
export default function SeeItAsLink({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <p className={styles.seeItAsRow}>
      <Link href={href} className={styles.seeItAsLink}>
        {SEE_IT_AS}
      </Link>
    </p>
  );
}
