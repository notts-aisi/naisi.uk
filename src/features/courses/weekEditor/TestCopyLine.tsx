import { TEST_COPY_LINE } from "@/lib/courses/weekEditor/words/ready";
import styles from "./ready.module.css";

/**
 * THE EDITOR'S ONE LINE ON THE TEST COPY OF THE SITE: weeks are finished
 * there and carried to the live site once, then changed on the live site.
 * `shown` is the server's word (`isTestCopy`, handed as `data.testCopy`);
 * nothing here reads where the page is. Staff only, and never on the live
 * site.
 */
export default function TestCopyLine({ shown }: { shown: boolean }) {
  if (!shown) return null;
  return <p className={styles.testCopy}>{TEST_COPY_LINE}</p>;
}
